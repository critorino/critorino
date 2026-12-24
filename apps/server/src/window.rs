//! The Windows app: the console in a window of its own. Pages come straight from the program, so no
//! port is open and no other program or website can reach them. While a payment is awaited, closing
//! the window leaves it in the tray, and a notification says when the money arrives.

use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::{Request, Response};
use serde_json::{Value, json};
use tao::dpi::{LogicalSize, PhysicalSize};
use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget};
use tao::platform::windows::{EventLoopBuilderExtWindows, IconExtWindows};
use tao::window::{Icon, Window, WindowBuilder};
use tokio::runtime::Runtime;
use tray_icon::menu::{Menu, MenuEvent, MenuItem};
use tray_icon::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use windows_sys::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
use windows_sys::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
use windows_sys::Win32::System::Threading::CreateMutexW;
use windows_sys::Win32::UI::WindowsAndMessaging::{HWND_BROADCAST, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_YESNO, MSG, MessageBoxW, PostMessageW, RegisterWindowMessageW};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows};

use crate::http::{App, handle};
use crate::launcher::open_browser;
use crate::settings::Settings;

const SCHEME: &str = "critorino";
const HOME: &str = "https://critorino.localhost/";
const APP_ID: &str = "Critorino.Desktop";
const WEBVIEW_PAGE: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
const PAGE_SCRIPT: &str = "window.CritorinoDesktop=Object.freeze({watch:(list)=>window.ipc.postMessage(JSON.stringify({watch:String(list)}))});";
const WATCH_SCRIPT: &str = "window.CritorinoWatch={list:()=>window.__list??'[]',arrived:(order,title,text)=>window.ipc.postMessage(JSON.stringify({arrived:{order,title,text}})),idle:()=>window.ipc.postMessage('{\"idle\":true}')};";

enum Message {
    Show,
    Quit,
    Watch(String),
    Arrived { order: String, title: String, text: String },
    Idle,
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn tell(text: &str, question: bool) -> bool {
    let flags = if question { MB_YESNO | MB_ICONINFORMATION } else { MB_ICONERROR };
    // SAFETY: both strings end in a zero and live until the call returns.
    unsafe { MessageBoxW(std::ptr::null_mut(), wide(text).as_ptr(), wide("Critorino").as_ptr(), flags) == IDYES }
}

/// The window opens unless the program is asked to work as a server or in the browser.
pub fn wanted() -> bool {
    let plain = std::env::args().skip(1).any(|argument| matches!(argument.as_str(), "--no-browser" | "--browser" | "--version"));
    if plain {
        // SAFETY: no pointers; without a console to attach to, nothing happens.
        unsafe { AttachConsole(ATTACH_PARENT_PROCESS) };
    }
    !plain
}

fn show_message() -> u32 {
    // SAFETY: the name ends in a zero.
    unsafe { RegisterWindowMessageW(wide("Critorino.Show").as_ptr()) }
}

/// False when another copy is open. That copy is asked to come forward.
fn only_copy() -> bool {
    // SAFETY: the name ends in a zero; the handle stays open for the life of the program on purpose.
    let taken = unsafe {
        CreateMutexW(std::ptr::null(), 0, wide("Local\\Critorino.Desktop").as_ptr());
        GetLastError() == ERROR_ALREADY_EXISTS
    };
    if taken {
        // SAFETY: a message without pointers.
        unsafe { PostMessageW(HWND_BROADCAST, show_message(), 0, 0) };
    }
    !taken
}

struct Size {
    width: f64,
    height: f64,
    maximized: bool,
}

fn saved_size(file: &Path) -> Size {
    let saved = std::fs::read(file).ok().and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok()).unwrap_or_default();
    let side = |name: &str, usual: f64, least: f64| saved[name].as_f64().filter(|value| (least..=10_000.0).contains(value)).unwrap_or(usual);
    Size { width: side("width", 1180.0, 380.0), height: side("height", 820.0, 480.0), maximized: saved["maximized"] == true }
}

fn save_size(file: &Path, window: &Window) {
    if window.is_minimized() {
        return;
    }
    let mut size = json!({ "maximized": window.is_maximized() });
    if window.is_maximized() {
        let before = saved_size(file);
        size["width"] = json!(before.width);
        size["height"] = json!(before.height);
    } else {
        let now: LogicalSize<f64> = PhysicalSize::to_logical(&window.inner_size(), window.scale_factor());
        size["width"] = json!(now.width);
        size["height"] = json!(now.height);
    }
    let _ = std::fs::write(file, size.to_string());
}

/// Windows shows notifications only from programs it can name.
fn register(data: &Path) {
    let picture = data.join("notification.png");
    let _ = std::fs::write(&picture, include_bytes!("../../web/public/icons/icon-192.png"));
    if let Ok((key, _)) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}")) {
        let _ = key.set_value("DisplayName", &"Critorino");
        let _ = key.set_value("IconUri", &picture.display().to_string());
    }
}

fn notify(proxy: &EventLoopProxy<Message>, title: &str, text: &str) {
    let proxy = proxy.clone();
    let _ = tauri_winrt_notification::Toast::new(APP_ID)
        .title(title)
        .text1(text)
        .on_activated(move |_| {
            let _ = proxy.send_event(Message::Show);
            Ok(())
        })
        .show();
}

struct Desktop {
    app: Arc<App>,
    runtime: Arc<Runtime>,
    proxy: EventLoopProxy<Message>,
    context: WebContext,
    size_file: PathBuf,
    window: Option<(WebView, Window)>,
    watcher: Option<(WebView, Window)>,
    tray: Option<TrayIcon>,
    told: bool,
}

impl Desktop {
    /// A web view that gets every page from the program and opens everything else in the browser.
    fn view(&mut self, window: &Window, path: &str, script: &str, tools: bool) -> wry::Result<WebView> {
        let (app, runtime, proxy) = (self.app.clone(), self.runtime.clone(), self.proxy.clone());
        let builder = WebViewBuilder::new_with_web_context(&mut self.context)
            .with_https_scheme(true)
            .with_devtools(tools)
            .with_initialization_script(script)
            .with_asynchronous_custom_protocol(SCHEME.into(), move |_, request, responder| {
                let app = app.clone();
                runtime.spawn(async move { responder.respond(answer(app, request).await) });
            })
            .with_ipc_handler(move |request| {
                if let Some(message) = read_message(request.body()) {
                    let _ = proxy.send_event(message);
                }
            })
            .with_navigation_handler(|url| {
                let ours = url.starts_with(HOME) || url.starts_with("blob:https://critorino.localhost/") || url == "about:blank";
                if !ours {
                    outside(&url);
                }
                ours
            })
            .with_new_window_req_handler(|url, _| {
                outside(&url);
                NewWindowResponse::Deny
            });
        builder.with_url(format!("{HOME}{path}")).build(window)
    }

    fn open(&mut self, target: &EventLoopWindowTarget<Message>) -> Result<(), String> {
        let size = saved_size(&self.size_file);
        let window = WindowBuilder::new()
            .with_title("Critorino")
            .with_window_icon(Icon::from_resource(1, None).ok())
            .with_inner_size(LogicalSize::new(size.width, size.height))
            .with_min_inner_size(LogicalSize::new(380.0, 480.0))
            .with_maximized(size.maximized)
            .with_visible(false)
            .build(target)
            .map_err(|error| error.to_string())?;
        let view = self.view(&window, "", PAGE_SCRIPT, cfg!(debug_assertions)).map_err(|error| error.to_string())?;
        window.set_visible(true);
        window.set_focus();
        self.window = Some((view, window));
        Ok(())
    }

    fn show(&mut self) {
        if let Some((_, window)) = &self.window {
            window.set_visible(true);
            window.set_minimized(false);
            window.set_focus();
        }
        self.tray = None;
    }

    fn watch(&mut self, target: &EventLoopWindowTarget<Message>, list: &str) {
        let waiting = serde_json::from_str::<Vec<Value>>(list).is_ok_and(|requests| !requests.is_empty());
        if !waiting {
            self.watcher = None;
            return;
        }
        let set = format!("window.__list={};", json!(list));
        if let Some((view, _)) = &self.watcher {
            let _ = view.evaluate_script(&set);
            return;
        }
        let Ok(window) = WindowBuilder::new().with_visible(false).build(target) else { return };
        if let Ok(view) = self.view(&window, "watch", &format!("{WATCH_SCRIPT}{set}"), false) {
            self.watcher = Some((view, window));
        }
    }

    /// Hides to the tray while a payment is awaited. Returns whether the program should end instead.
    fn close(&mut self) -> bool {
        let Some((_, window)) = &self.window else { return true };
        save_size(&self.size_file, window);
        if self.watcher.is_none() {
            return true;
        }
        window.set_visible(false);
        let menu = Menu::new();
        let _ = menu.append(&MenuItem::with_id("show", "Open Critorino", true, None));
        let _ = menu.append(&MenuItem::with_id("quit", "Stop watching and close", true, None));
        self.tray = tray_icon::Icon::from_resource(1, None).ok().and_then(|icon| TrayIconBuilder::new().with_icon(icon).with_tooltip("Critorino: waiting for a payment").with_menu(Box::new(menu)).with_menu_on_left_click(false).build().ok());
        if !self.told {
            self.told = true;
            notify(&self.proxy, "Critorino is waiting for your payment", "It stays next to the clock until the payment arrives or expires.");
        }
        false
    }
}

fn outside(url: &str) {
    if ["https://", "mailto:", "bitcoin:", "ethereum:", "tron:", "solana:", "monero:"].iter().any(|start| url.starts_with(start)) {
        open_browser(url);
    }
}

fn read_message(body: &str) -> Option<Message> {
    let message: Value = serde_json::from_str(body).ok()?;
    if let Some(list) = message["watch"].as_str() {
        return Some(Message::Watch(list.to_owned()));
    }
    if message["idle"] == true {
        return Some(Message::Idle);
    }
    let arrived = &message["arrived"];
    let text = |name: &str| arrived[name].as_str().map(|value| value.chars().take(200).collect::<String>());
    Some(Message::Arrived { order: text("order")?, title: text("title")?, text: text("text")? })
}

async fn answer(app: Arc<App>, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    if request.uri().path() == "/watch" {
        let page = app.settings.pages.read("watch.html").unwrap_or_default();
        return Response::builder().header("content-type", "text/html; charset=utf-8").body(Cow::Owned(page.to_vec())).unwrap_or_default();
    }
    let (parts, body) = request.into_parts();
    let (parts, body) = handle(app, Request::from_parts(parts, Full::new(Bytes::from(body))), false).await.into_parts();
    let bytes = body.collect().await.map(|body| body.to_bytes()).unwrap_or_default();
    Response::from_parts(parts, Cow::Owned(bytes.to_vec()))
}

pub fn run() -> ! {
    if !only_copy() {
        std::process::exit(0);
    }
    if wry::webview_version().is_err() {
        if tell("Critorino shows its window with Microsoft Edge WebView2, which this computer does not have.\n\nOpen Microsoft's page to install it?", true) {
            open_browser(WEBVIEW_PAGE);
        }
        std::process::exit(1);
    }
    let settings = Settings::from_env().unwrap_or_else(|message| fail(&message));
    let data = settings.data_dir.clone().unwrap_or_else(std::env::temp_dir);
    let _ = std::fs::create_dir_all(&data);
    register(&data);
    let app = crate::open(settings).unwrap_or_else(|message| fail(&message));
    let runtime = Arc::new(Runtime::new().unwrap_or_else(|error| fail(&error.to_string())));

    let show = show_message();
    let mut builder = EventLoopBuilder::<Message>::with_user_event();
    let (sender, receiver) = std::sync::mpsc::channel::<EventLoopProxy<Message>>();
    let mut proxy_for_hook: Option<EventLoopProxy<Message>> = None;
    builder.with_msg_hook(move |message| {
        // SAFETY: tao passes a pointer to the message it is about to handle.
        if unsafe { (*message.cast::<MSG>()).message } == show {
            if proxy_for_hook.is_none() {
                proxy_for_hook = receiver.try_recv().ok();
            }
            if let Some(proxy) = &proxy_for_hook {
                let _ = proxy.send_event(Message::Show);
            }
        }
        false
    });
    let events = builder.build();
    let proxy = events.create_proxy();
    let _ = sender.send(proxy.clone());
    let menu = proxy.clone();
    MenuEvent::set_event_handler(Some(Arc::new(move |event: MenuEvent| {
        let _ = menu.send_event(if event.id.as_ref() == "quit" { Message::Quit } else { Message::Show });
    })));
    let tray = proxy.clone();
    TrayIconEvent::set_event_handler(Some(move |event| {
        if matches!(event, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }) {
            let _ = tray.send_event(Message::Show);
        }
    }));

    let mut desktop = Desktop { app, runtime, proxy, context: WebContext::new(Some(data.join("WebView"))), size_file: data.join("window.json"), window: None, watcher: None, tray: None, told: false };
    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::NewEvents(StartCause::Init) => {
                if let Err(message) = desktop.open(target) {
                    fail(&message);
                }
            }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                if desktop.close() {
                    *flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(message) => match message {
                Message::Show => desktop.show(),
                Message::Quit => *flow = ControlFlow::Exit,
                Message::Watch(list) => desktop.watch(target, &list),
                Message::Arrived { order, title, text } => {
                    notify(&desktop.proxy, &title, &text);
                    if let Some((view, _)) = &desktop.watcher {
                        let _ = view.evaluate_script(&format!("window.__list=JSON.stringify(JSON.parse(window.__list).filter((item)=>item.order!=={}));", json!(order)));
                    }
                }
                Message::Idle => {
                    desktop.watcher = None;
                    if desktop.window.as_ref().is_some_and(|(_, window)| !window.is_visible()) {
                        *flow = ControlFlow::Exit;
                    }
                }
            },
            // Its links die with this program, and Cloudflare's must not be left running alone.
            Event::LoopDestroyed => desktop.runtime.block_on(desktop.app.tunnel.close()),
            _ => {}
        }
    })
}

fn fail(message: &str) -> ! {
    tell(&format!("Critorino could not start.\n\n{message}"), false);
    std::process::exit(1);
}

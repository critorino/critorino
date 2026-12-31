/** A document of the public site: where it is served, where its text lives and what search engines read. */
export interface DocPage {
  path: string;
  source: string;
  title: string;
  description: string;
  share: string;
  aside?: string;
  md?: string;
  label?: string;
  summary?: string;
  status?: string;
  language?: string;
  guide?: Guide;
}

interface GuideText {
  label: string;
  summary: string;
  title: string;
  description: string;
}

/** An answer to one question people search for. The text is in site/guides/, one file per language. */
export interface Guide {
  slug: string;
  icon: string;
  /** The day its facts were last read at their source. Shown on the page and given to search engines. */
  checked: string;
  action: readonly [href: string, text: string];
  related: readonly string[];
  /** The service it is about. The guide is left out where that service does not run. */
  needs?: "CRITORINO_API" | "CRITORINO_BUY" | "CRITORINO_SWAP";
  en: GuideText;
  es: GuideText;
}

const FOLDER = "/guides";
const REQUEST = ["/request", "Request a payment"] as const;
const FIRST_LINK = ["/request", "Make your first link"] as const;

export const GUIDES: readonly Guide[] = [
  {
    slug: "fees-and-limits",
    icon: "docs",
    checked: "2026-12-22",
    action: REQUEST,
    related: ["card-payments", "get-paid-without-stripe"],
    en: {
      label: "Fees and limits",
      summary: "What each payment costs, the smallest and largest amounts, and what never happens.",
      title: "Fees and limits for crypto and card payments",
      description: "No Critorino fee on a direct crypto payment. Cards: one service fee, 6% today, plus the provider's 3.5-7%. Every cost and limit, with a $100 example.",
    },
    es: {
      label: "Comisiones y límites",
      summary: "Cuánto cuesta cada pago, los montos mínimos y máximos, y lo que nunca pasa.",
      title: "Comisiones y límites de los pagos en cripto y con tarjeta",
      description: "Critorino no cobra por un pago directo en cripto. Con tarjeta: una comisión de servicio, hoy 6%, más el 3.5-7% del proveedor. Costos y límites, con un ejemplo.",
    },
  },
  {
    slug: "card-payments",
    icon: "card",
    checked: "2026-12-22",
    action: REQUEST,
    related: ["fees-and-limits", "invoice-in-usdc"],
    en: {
      label: "When a customer pays by card",
      summary: "The steps, the ID a card provider may ask for, why a payment can fail, and refunds.",
      title: "What happens when your customer pays by card",
      description: "The steps, the ID a card provider may ask your customer for, why a card payment can fail, what you receive in USDC and how refunds work.",
    },
    es: {
      label: "Cuando un cliente paga con tarjeta",
      summary: "Los pasos, la identificación que puede pedir el proveedor, por qué puede fallar un pago y los reembolsos.",
      title: "Qué pasa cuando tu cliente paga con tarjeta",
      description: "Los pasos, la identificación que el proveedor puede pedirle a tu cliente, por qué puede fallar un pago con tarjeta, qué recibes en USDC y cómo son los reembolsos.",
    },
  },
  {
    slug: "get-paid-without-stripe",
    icon: "store",
    checked: "2026-12-22",
    action: REQUEST,
    related: ["payment-gateway-without-kyc", "invoice-in-usdc", "fees-and-limits"],
    en: {
      label: "Get paid without Stripe",
      summary: "Four ways to charge online from Argentina, Chile, Colombia, Peru or Uruguay, with their fees and countries.",
      title: "Get paid online without Stripe in Latin America",
      description: "Stripe opens accounts only in Brazil and Mexico. Four ways to charge online from Argentina, Chile, Colombia, Peru or Uruguay, with their fees and papers.",
    },
    es: {
      label: "Cobrar sin Stripe",
      summary: "Cuatro formas de cobrar en línea desde Argentina, Chile, Colombia, Perú o Uruguay, con sus comisiones y países.",
      title: "Cobrar en línea sin Stripe en Colombia, Argentina, Perú o Chile",
      description: "Stripe solo abre cuentas en Brasil y México. Cuatro formas de cobrar desde Argentina, Chile, Colombia, Perú o Uruguay, con sus comisiones y requisitos.",
    },
  },
  {
    slug: "invoice-in-usdc",
    icon: "payments",
    checked: "2026-12-22",
    action: REQUEST,
    related: ["get-paid-without-stripe", "card-payments", "fees-and-limits"],
    en: {
      label: "Charge a client abroad in USDC",
      summary: "What to agree on first, the PDF or link, a message to copy, and what to do if they can't pay in crypto.",
      title: "How to invoice a client abroad in USDC",
      description: "Agree on the coin and network, send a PDF or a link, check the payment, and what to do when a client can't pay in crypto. With a message to copy.",
    },
    es: {
      label: "Cobrarle en USDC a un cliente del exterior",
      summary: "Qué acordar antes, el PDF o el enlace, un mensaje para copiar y qué hacer si no puede pagar en cripto.",
      title: "Cómo cobrarle en USDC a un cliente del exterior",
      description: "Acuerda la moneda y la red, envía un PDF o un enlace, revisa el pago, y qué hacer si tu cliente no puede pagar en cripto. Con un mensaje para copiar.",
    },
  },
  {
    slug: "ai-app-builders",
    icon: "spark",
    checked: "2026-12-22",
    action: ["#what-to-paste", "Copy the text"],
    related: ["card-payments", "fees-and-limits"],
    en: {
      label: "Payments in an app you build with AI",
      summary: "One paragraph for Lovable, Replit, Bolt, Cursor, Claude Code or Codex, and the mistake to avoid.",
      title: "Add crypto payments in Lovable, Replit, Bolt or Cursor",
      description: "One paragraph to paste into Lovable, Replit, Bolt, Cursor, Claude Code or Codex, and your app takes crypto. No account to open and no secret key to hide.",
    },
    es: {
      label: "Pagos en una app que haces con IA",
      summary: "Un párrafo para Lovable, Replit, Bolt, Cursor, Claude Code o Codex, y el error que hay que evitar.",
      title: "Agrega pagos en cripto en Lovable, Replit, Bolt o Cursor",
      description: "Un párrafo para pegar en Lovable, Replit, Bolt, Cursor, Claude Code o Codex, y tu app recibe cripto. Sin cuenta que abrir ni clave secreta que esconder.",
    },
  },
  {
    slug: "subscriptions-and-credits",
    icon: "store",
    checked: "2026-12-22",
    action: ["/shop", "Open a practice shop"],
    related: ["ai-app-builders", "card-payments"],
    needs: "CRITORINO_API",
    en: {
      label: "Subscriptions and credits in your app",
      summary: "Sell a monthly plan or a pack of credits from an app built with AI, with no server and no secret key.",
      title: "Charge subscriptions or credits in your app, with no server",
      description: "Sell a monthly plan, a pack of credits or a download from any app or page. No server and no secret key, free for your first 10 customers, with a text for your AI.",
    },
    es: {
      label: "Suscripciones y créditos en tu app",
      summary: "Vende un plan mensual o un paquete de créditos desde una app hecha con IA, sin servidor ni clave secreta.",
      title: "Cobra una suscripción o vende créditos en tu app, sin servidor",
      description: "Vende un plan mensual, un paquete de créditos o una descarga desde cualquier app o página. Sin servidor ni clave secreta, gratis para tus primeros 10 clientes.",
    },
  },
  {
    slug: "lemon-squeezy-alternative",
    icon: "move",
    checked: "2026-12-22",
    action: FIRST_LINK,
    related: ["get-paid-without-stripe", "fees-and-limits"],
    en: {
      label: "Lemon Squeezy is closing",
      summary: "The dates, where to move by what you sell, and what a payment link can and can't replace.",
      title: "Lemon Squeezy is closing: where to move before 31 March 2027",
      description: "Lemon Squeezy stops taking payments on 31 March 2027. The dates, where to move by what you sell, and what a payment link can and can't replace.",
    },
    es: {
      label: "Lemon Squeezy cierra",
      summary: "Las fechas, a dónde mudarte según lo que vendes, y qué puede reemplazar un enlace de pago y qué no.",
      title: "Lemon Squeezy cierra: a dónde mudarte antes de abril de 2027",
      description: "Lemon Squeezy deja de recibir pagos el 31 de marzo de 2027. Las fechas, a dónde mudarte según lo que vendes, y qué puede reemplazar un enlace de pago y qué no.",
    },
  },
  {
    slug: "coinbase-commerce-alternative",
    icon: "shield",
    checked: "2026-12-22",
    action: FIRST_LINK,
    related: ["self-hosted-crypto-payments", "fees-and-limits"],
    en: {
      label: "After Coinbase Commerce",
      summary: "How a self-custodial link compares with Coinbase Business: custody, countries, ID and fees.",
      title: "Coinbase Commerce has closed: a self-custodial alternative",
      description: "Coinbase Commerce closed on 31 March 2026. How a self-custodial payment link compares with Coinbase Business: who holds the money, countries, ID checks and fees.",
    },
    es: {
      label: "Después de Coinbase Commerce",
      summary: "Cómo se compara un enlace sin custodia con Coinbase Business: quién tiene el dinero, países, identificación y comisiones.",
      title: "Coinbase Commerce cerró: una alternativa sin custodia",
      description: "Coinbase Commerce cerró el 31 de marzo de 2026. Un enlace de pago sin custodia frente a Coinbase Business: quién tiene el dinero, países, KYC y comisiones.",
    },
  },
  {
    slug: "accept-usdt",
    icon: "exchange",
    checked: "2026-12-22",
    action: FIRST_LINK,
    related: ["fees-and-limits", "invoice-in-usdc"],
    en: {
      label: "Accept USDT on your website",
      summary: "Which network to choose, what each one costs your customer, and the mistakes that lose money.",
      title: "Accept USDT on your website: TRC-20, ERC-20, BEP-20 or Solana",
      description: "Take USDT on your site with a link and no account. Which network to choose, what a transfer costs on each, and the mistakes that lose money.",
    },
    es: {
      label: "Recibe USDT en tu página web",
      summary: "Qué red elegir, cuánto le cuesta cada una a tu cliente y los errores que hacen perder dinero.",
      title: "Recibe USDT en tu página web: TRC-20, ERC-20, BEP-20 o Solana",
      description: "Recibe USDT en tu sitio con un enlace y sin cuenta. Qué red elegir, cuánto cuesta enviar por cada una y los errores que hacen perder dinero.",
    },
  },
  {
    slug: "woocommerce-crypto-payments",
    icon: "store",
    checked: "2026-12-24",
    action: ["/download#woocommerce", "Get the plugin"],
    related: ["woocommerce-card-payments", "high-risk-payment-processor", "accept-usdt"],
    needs: "CRITORINO_API",
    en: {
      label: "Crypto on WooCommerce",
      summary: "A free plugin that sends each payment to your own wallet and moves the order by itself. Setup, limits and refunds.",
      title: "Accept crypto on WooCommerce, with no KYC for the shop",
      description: "Take Bitcoin, USDC and USDT in WooCommerce, straight to your own wallet, with a free plugin. Setup in five steps, what it sends, refunds and limits.",
    },
    es: {
      label: "Cripto en WooCommerce",
      summary: "Un plugin gratis que envía cada pago a tu propia billetera y mueve el pedido solo. Instalación, límites y devoluciones.",
      title: "Acepta cripto en WooCommerce, sin KYC para la tienda",
      description: "Recibe Bitcoin, USDC y USDT en WooCommerce, directo a tu billetera, con un plugin gratis. Instalación en cinco pasos, qué envía, devoluciones y límites.",
    },
  },
  {
    slug: "woocommerce-card-payments",
    icon: "card",
    checked: "2026-12-27",
    action: ["/download#woocommerce", "Get the plugin"],
    related: ["woocommerce-crypto-payments", "card-payments", "is-critorino-safe"],
    needs: "CRITORINO_API",
    en: {
      label: "Cards on WooCommerce, paid out in USDC",
      summary: "What a $100 order costs next to WooPayments, when it is worth it, the setup and what to tell customers.",
      title: "WooCommerce card payments to USDC, no merchant account",
      description: "Take cards in WooCommerce and receive USDC in your own wallet, with no merchant account. The cost of a $100 order, who shows ID, setup and when to use another.",
    },
    es: {
      label: "Tarjetas en WooCommerce, y cobras en USDC",
      summary: "Cuánto cuesta un pedido de $100 frente a WooPayments, cuándo vale la pena, cómo activarlo y qué avisar.",
      title: "Pagos con tarjeta en WooCommerce que llegan en USDC",
      description: "Recibe tarjetas en WooCommerce y cobra en USDC en tu billetera, sin cuenta de comercio. Cuánto cuesta un pedido de $100, quién se identifica y cómo activarlo.",
    },
  },
  {
    slug: "what-is-critorino",
    icon: "store",
    checked: "2026-12-31",
    action: FIRST_LINK,
    related: ["everything-you-can-do", "is-critorino-safe", "fees-and-limits"],
    en: {
      label: "What is Critorino?",
      summary: "What it does, what it costs, what it is not, and how to know that you are on the right site.",
      title: "What is Critorino? Crypto and card payments to your wallet",
      description: "Critorino is free, open-source software to get paid in crypto or by card into your own wallet. What it does, what it costs and what it is not.",
    },
    es: {
      label: "¿Qué es Critorino?",
      summary: "Qué hace, cuánto cuesta, qué no es y cómo saber que estás en el sitio correcto.",
      title: "¿Qué es Critorino? Cobra en cripto o con tarjeta",
      description: "Critorino es un programa gratis y de código abierto para cobrar en cripto o con tarjeta, directo en tu billetera. Qué hace, cuánto cuesta y qué no es.",
    },
  },
  {
    slug: "is-critorino-safe",
    icon: "shield",
    checked: "2026-12-27",
    action: FIRST_LINK,
    related: ["fees-and-limits", "payment-gateway-without-kyc", "self-hosted-crypto-payments"],
    en: {
      label: "Is Critorino safe?",
      summary: "Who touches the money, five checks you can do yourself, and what nobody has audited yet.",
      title: "Is Critorino safe? How to check it yourself",
      description: "Who touches the money in each kind of payment, five checks you can do in ten minutes, what we never ask for, and what nobody has audited yet.",
    },
    es: {
      label: "¿Es seguro Critorino?",
      summary: "Quién toca el dinero, cinco cosas que puedes revisar tú y qué no ha auditado nadie todavía.",
      title: "¿Es seguro Critorino? Cómo revisarlo tú mismo",
      description: "Quién toca el dinero en cada tipo de pago, cinco cosas que puedes revisar en diez minutos, qué no te pedimos nunca y qué no ha auditado nadie todavía.",
    },
  },
  {
    slug: "payment-gateway-without-kyc",
    icon: "shield",
    checked: "2026-12-29",
    action: FIRST_LINK,
    related: ["high-risk-payment-processor", "card-payments", "woocommerce-card-payments"],
    en: {
      label: "A payment gateway without KYC",
      summary: "Who shows ID and who doesn't, from cards to crypto in your wallet, and what it costs.",
      title: "Payment gateway without KYC for the seller: cards and crypto",
      description: "Take crypto and cards with no ID, company or account of your own. Card customers may be verified by the card provider. Steps, a $100 example and the limits.",
    },
    es: {
      label: "Una pasarela de pago sin KYC",
      summary: "Quién muestra su identificación y quién no, de la tarjeta a cripto en tu billetera, y cuánto cuesta.",
      title: "Pasarela de pago sin KYC para quien vende: tarjetas y cripto",
      description: "Recibe cripto y tarjetas sin identificarte, sin empresa y sin cuenta. A quien paga con tarjeta puede verificarlo el proveedor. Pasos, costos y límites.",
    },
  },
  {
    slug: "high-risk-payment-processor",
    icon: "move",
    checked: "2026-12-29",
    action: FIRST_LINK,
    related: ["payment-gateway-without-kyc", "woocommerce-crypto-payments", "fees-and-limits"],
    en: {
      label: "Turned down as high risk",
      summary: "What a high-risk account holds back, what crypto to your own wallet changes, and what it can't do.",
      title: "High-risk payment processor alternative: crypto to your wallet",
      description: "No application and no reserve: take crypto to your own wallet when card companies turn you down. A side-by-side comparison, what cards allow and the rules.",
    },
    es: {
      label: "Te rechazaron por alto riesgo",
      summary: "Qué retiene una cuenta de alto riesgo, qué cambia con cripto en tu propia billetera y qué no puede hacer.",
      title: "Pasarela de pago de alto riesgo: la alternativa en cripto",
      description: "Sin solicitud y sin retenciones: cobra en cripto en tu propia billetera si te rechazan las empresas de tarjetas. Comparación, qué pasa con las tarjetas y reglas.",
    },
  },
  {
    slug: "swap-crypto-without-kyc",
    icon: "exchange",
    checked: "2026-12-29",
    action: ["/swap", "Swap coins"],
    related: ["swap-btc-to-usdt", "swap-to-monero", "buy-crypto-with-card-kyc"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "Swap crypto without KYC",
      summary: "How a swap with no account works, when somebody can still ask for ID, and what arrives.",
      title: "Crypto swap without KYC: how it works and when ID is asked",
      description: "Swap Bitcoin, Monero, USDT and about 3,000 coins with no account. When a flagged swap can be asked for ID, real amounts, and what others can see.",
    },
    es: {
      label: "Cambiar cripto sin KYC",
      summary: "Cómo funciona un cambio sin cuenta, cuándo te pueden pedir identificación y cuánto llega.",
      title: "Cambiar cripto sin KYC: cómo funciona y cuándo piden ID",
      description: "Cambia Bitcoin, Monero, USDT y unas 3,000 monedas sin cuenta. Cuándo pueden pedirte identificación, cuánto llega de verdad y qué pueden ver los demás.",
    },
  },
  {
    slug: "usdt-trc20-to-erc20",
    icon: "move",
    checked: "2026-12-29",
    action: ["/swap#from=usdt:trx&to=usdt:eth&amount=100", "Swap USDT"],
    related: ["get-trx-without-trx", "move-usdc-between-networks", "swap-crypto-without-kyc"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "USDT from TRC-20 to ERC-20",
      summary: "What 100 and 500 USDT on TRON become on eight other networks and coins, step by step.",
      title: "USDT TRC-20 to ERC-20, BEP-20 or Solana: what arrives",
      description: "Move USDT from TRON to Ethereum, BNB Smart Chain, Solana or Polygon with no account. What 100 and 500 USDT become, the steps and a cheaper way.",
    },
    es: {
      label: "USDT de TRC-20 a ERC-20",
      summary: "En qué se convierten 100 y 500 USDT de TRON en ocho redes y monedas, paso a paso.",
      title: "Pasar USDT de TRC-20 a ERC-20, BEP-20 o Solana",
      description: "Pasa USDT de TRON a Ethereum, BNB Smart Chain, Solana o Polygon sin cuenta. Cuánto llega de 100 y 500 USDT, los pasos y una forma más barata.",
    },
  },
  {
    slug: "swap-btc-to-usdt",
    icon: "exchange",
    checked: "2026-12-29",
    action: ["/swap#from=btc:btc&to=usdt:trx&amount=0.01", "Swap BTC to USDT"],
    related: ["swap-crypto-without-kyc", "usdt-trc20-to-erc20", "swap-to-monero"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "Swap BTC to USDT",
      summary: "What 0.002, 0.01 and 0.05 BTC become on TRON and Ethereum, the way back, and which network to choose.",
      title: "Swap BTC to USDT with no account: TRC-20 or ERC-20",
      description: "Swap Bitcoin to USDT, or USDT to BTC, from wallet to wallet. What arrives for five amounts, how far that is from the market price, and which network to pick.",
    },
    es: {
      label: "Cambiar BTC a USDT",
      summary: "En qué se convierten 0.002, 0.01 y 0.05 BTC en TRON y Ethereum, el camino de vuelta y qué red elegir.",
      title: "Cambiar BTC a USDT sin cuenta: TRC-20 o ERC-20",
      description: "Cambia Bitcoin a USDT, o USDT a BTC, de billetera a billetera. Cuánto llega con cinco montos, qué tan lejos queda del precio de mercado y qué red elegir.",
    },
  },
  {
    slug: "swap-sol-to-eth",
    icon: "exchange",
    checked: "2026-12-29",
    action: ["/swap#from=sol:sol&to=eth:eth&amount=10", "Swap SOL to ETH"],
    related: ["move-usdc-between-networks", "swap-btc-to-usdt", "swap-crypto-without-kyc"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "Swap SOL to ETH",
      summary: "Real ETH in your own wallet, what 2, 10 and 50 SOL become, and when a bridge is the better choice.",
      title: "Swap SOL to ETH, or ETH to SOL, with no wallet to connect",
      description: "Send SOL and receive ETH on Ethereum or Base, or the other way. What arrives for several amounts, the whole cost, and how it compares with a bridge.",
    },
    es: {
      label: "Cambiar SOL a ETH",
      summary: "ETH de verdad en tu propia billetera, en qué se convierten 2, 10 y 50 SOL y cuándo conviene más un puente.",
      title: "Cambiar SOL a ETH, o ETH a SOL, sin conectar una billetera",
      description: "Envía SOL y recibe ETH en Ethereum o Base, o al revés. Cuánto llega con varios montos, el costo completo y cómo se compara con un puente.",
    },
  },
  {
    slug: "swap-to-monero",
    icon: "shield",
    checked: "2026-12-29",
    action: ["/swap#from=btc:btc&to=xmr:xmr&amount=0.01", "Swap to Monero"],
    related: ["swap-crypto-without-kyc", "swap-btc-to-usdt"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "Swap BTC, SOL or LTC to Monero",
      summary: "What several amounts become in XMR, the wallet you need first, and what stays private.",
      title: "Swap BTC, SOL or LTC to Monero (XMR) with no account",
      description: "Send Bitcoin, Solana or Litecoin and receive XMR in your own wallet. What arrives, why small swaps cost more, the wallet you need, and what others can see.",
    },
    es: {
      label: "Cambiar BTC, SOL o LTC a Monero",
      summary: "En cuánto XMR se convierten varios montos, la billetera que necesitas primero y qué queda privado.",
      title: "Cambiar BTC, SOL o LTC a Monero (XMR) sin cuenta",
      description: "Envía Bitcoin, Solana o Litecoin y recibe XMR en tu billetera. Cuánto llega, por qué los montos pequeños cuestan más y qué pueden ver los demás.",
    },
  },
  {
    slug: "move-usdc-between-networks",
    icon: "move",
    checked: "2026-12-29",
    action: ["/swap#from=usdc:sol&to=usdc:base&amount=100", "Move USDC"],
    related: ["usdt-trc20-to-erc20", "swap-sol-to-eth", "accept-usdt"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "Move USDC between networks",
      summary: "What 100 and 500 USDC become between Solana, Ethereum, Base and TRON, and the cheaper ways.",
      title: "Move USDC from Solana to Ethereum or Base, and back",
      description: "Move USDC between Solana, Ethereum and Base, or change it to USDT on TRON, with no wallet to connect. What arrives, the whole cost and cheaper ways.",
    },
    es: {
      label: "Pasar USDC entre redes",
      summary: "En qué se convierten 100 y 500 USDC entre Solana, Ethereum, Base y TRON, y las formas más baratas.",
      title: "Pasar USDC de Solana a Ethereum o Base, y al revés",
      description: "Pasa USDC entre Solana, Ethereum y Base, o cámbialo a USDT en TRON, sin conectar una billetera. Cuánto llega, el costo completo y formas más baratas.",
    },
  },
  {
    slug: "get-trx-without-trx",
    icon: "spark",
    checked: "2026-12-29",
    action: ["/swap#from=sol:sol&to=trx:trx&amount=0.4", "Get TRX"],
    related: ["usdt-trc20-to-erc20", "accept-usdt"],
    needs: "CRITORINO_SWAP",
    en: {
      label: "USDT stuck without TRX",
      summary: "How to get TRX for the fee from another coin, how much you need, and what to do if you have nothing else.",
      title: "No TRX to send your USDT? How to get some without an exchange",
      description: "USDT on TRON can't move without TRX for the fee. Bring TRX from SOL, BTC, ETH or LTC with no account, see how much you need, and what to do with only USDT.",
    },
    es: {
      label: "USDT atascado sin TRX",
      summary: "Cómo conseguir TRX para la comisión desde otra moneda, cuánto necesitas y qué hacer si no tienes nada más.",
      title: "¿No tienes TRX para enviar tu USDT? Cómo conseguirlo",
      description: "El USDT de TRON no se mueve sin TRX para la comisión. Trae TRX desde SOL, BTC, ETH o LTC sin cuenta, mira cuánto necesitas y qué hacer si solo tienes USDT.",
    },
  },
  {
    slug: "everything-you-can-do",
    icon: "store",
    checked: "2026-12-29",
    action: ["/request", "Request a payment"],
    related: ["fees-and-limits", "is-critorino-safe"],
    en: {
      label: "Everything you can do here",
      summary: "Every service in one list, from a payment link to a payout, with a link to start each one.",
      title: "Everything you can do with Critorino: the full list",
      description: "Payment links, invoices, cards, subscriptions, swaps, crypto by card, payouts, apps, a Telegram bot and an API. Every service, what it costs and where to start.",
    },
    es: {
      label: "Todo lo que puedes hacer aquí",
      summary: "Cada servicio en una lista, desde un enlace de pago hasta un pago a tu equipo, con un enlace para empezar.",
      title: "Todo lo que puedes hacer con Critorino: la lista completa",
      description: "Enlaces de pago, facturas, tarjetas, suscripciones, cambios, compra de cripto, pagos a equipos, aplicaciones, un bot de Telegram y una API. Dónde empezar cada uno.",
    },
  },
  {
    slug: "buy-crypto-with-card-kyc",
    icon: "card",
    checked: "2026-12-29",
    action: ["/buy", "Buy with a card"],
    related: ["swap-crypto-without-kyc", "is-critorino-safe"],
    needs: "CRITORINO_BUY",
    en: {
      label: "Buy crypto by card: the ID checks",
      summary: "What the card provider can ask you for, what $100 and $300 become, and ways that need no card.",
      title: "Buy crypto with a card without KYC? What they can ask you",
      description: "A licensed provider takes the card and may ask for ID. What it can ask for, what $100 and $300 become in USDT or BTC, and ways that need no card.",
    },
    es: {
      label: "Comprar cripto con tarjeta y el KYC",
      summary: "Qué puede pedirte el proveedor de tarjetas, cuánto llega de $100 y $300, y formas sin tarjeta.",
      title: "¿Comprar cripto con tarjeta sin KYC? Qué te pueden pedir",
      description: "El pago lo recibe un proveedor con licencia, que puede pedirte identificación. Qué puede pedir, cuánto llega de $100 y $300 en USDT o BTC, y formas sin tarjeta.",
    },
  },
  {
    slug: "self-hosted-crypto-payments",
    icon: "terminal",
    checked: "2026-12-22",
    action: ["/open-source", "Run your own copy"],
    related: ["coinbase-commerce-alternative", "accept-usdt"],
    en: {
      label: "Self-hosted programs compared",
      summary: "BTCPay Server, Bitcart, SHKeeper, DV.net and Critorino: coins, server size, store plugins and when each one fits.",
      title: "Self-hosted crypto payments compared: BTCPay and four more",
      description: "BTCPay Server, Bitcart, SHKeeper, DV.net and Critorino side by side: coins, server size, store plugins, licences, and which one fits what you sell.",
    },
    es: {
      label: "Programas para tu propio servidor",
      summary: "BTCPay Server, Bitcart, SHKeeper, DV.net y Critorino: monedas, servidor, complementos y cuándo conviene cada uno.",
      title: "Pagos en cripto en tu propio servidor: BTCPay y cuatro más",
      description: "BTCPay Server, Bitcart, SHKeeper, DV.net y Critorino lado a lado: monedas, servidor que piden, complementos para tiendas, licencias y cuál te conviene.",
    },
  },
];

const pathOf = (guide: Guide): string => `${FOLDER}/${guide.slug}`;

const OFFERED = GUIDES.filter((guide) => !guide.needs || process.env[guide.needs] === "on");

export const GUIDE_PAGES: readonly DocPage[] = OFFERED.map((guide) => ({
  path: pathOf(guide), source: `apps/web/site/guides/${guide.slug}.md`, md: guide.slug, label: guide.en.label, summary: guide.en.summary, title: guide.en.title, description: guide.en.description, share: guide.en.title, guide,
}));

export const GUIDE_OWN_PAGES: readonly DocPage[] = OFFERED.map((guide) => ({
  path: pathOf(guide), source: `apps/web/site/guides/es/${guide.slug}.md`, md: `${guide.slug}.es`, language: "es", title: guide.es.title, description: guide.es.description, share: guide.es.title, guide,
}));

/** Names and summaries that other pages show, so that a translated page can use them. */
export const GUIDE_PHRASES: Readonly<Record<string, string>> = Object.fromEntries(GUIDES.flatMap(({ en, es }) => [[en.label, es.label], [en.summary, es.summary]]));

export const guideLinks = (): string => `<ul class="longer-links">${OFFERED.map((guide) => `<li><a href="${pathOf(guide)}">${guide.en.label}</a></li>`).join("")}</ul>`;

export function relatedGuides(guide: Guide | undefined): string {
  if (!guide) return "";
  const cards = guide.related.map((slug) => {
    const other = OFFERED.find((entry) => entry.slug === slug);
    if (!other) throw new Error(`${guide.slug} points to a guide that does not exist: ${slug}`);
    return `<li><a class="related-card ticket glass" href="${pathOf(other)}"><span class="ladder-icon" data-icon="${other.icon}" aria-hidden="true"></span><strong>${other.en.label}</strong><span>${other.en.summary}</span></a></li>`;
  });
  return `<nav class="related" aria-labelledby="related-heading"><h2 id="related-heading">Related answers</h2><ul>${cards.join("")}</ul></nav>`;
}

/** What search engines read about a guide: who wrote it and when its facts were checked. */
export function guideData(page: DocPage, siteUrl: string): string {
  if (!page.guide) return "";
  const url = `${siteUrl}${page.language ? `/${page.language}` : ""}${page.path}`;
  const publisher = { "@type": "Organization", name: "Critorino", url: `${siteUrl}/`, logo: `${siteUrl}/icons/icon-512.png` };
  const data = {
    "@context": "https://schema.org",
    "@graph": [{ "@type": "Article", headline: page.title, description: page.description, url, mainEntityOfPage: url, image: `${siteUrl}/icons/share.png`, inLanguage: page.language ?? "en", datePublished: page.guide.checked, dateModified: page.guide.checked, author: publisher, publisher }],
  };
  return `\n  <script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

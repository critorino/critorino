# From no key to a paid order. Nothing to install and no account: python first_payment.py
import hashlib, itertools, json, os, urllib.error, urllib.request

API = os.environ.get("CRITORINO_API", "https://api.critorino.com") + "/api/v1"


def critorino(path, key="", body=None, once=""):
    headers = {"content-type": "application/json", "user-agent": "my-shop/1.0"}
    if key:
        headers["authorization"] = f"Bearer {key}"
    if once:
        headers["idempotency-key"] = once
    data = json.dumps(body).encode() if body else None
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{API}/{path}", data, headers), timeout=30) as answer:
            return json.load(answer)
    except urllib.error.HTTPError as problem:
        said = json.load(problem)["error"]
        raise SystemExit(f"{said['message']} {said.get('hint', '')}")


# 1. A key costs your computer a few seconds of work instead of a sign-up. Keep it: it is shown once.
work = critorino("keys/challenge")
limit = 1 << (256 - work["difficulty"])
nonce = next(str(n) for n in itertools.count() if int.from_bytes(hashlib.sha256(f"{work['challenge']}:{n}".encode()).digest(), "big") < limit)
key = critorino("keys", body={"mode": "test", "challenge": work["challenge"], "nonce": nonce})["apiKey"]
print("Your practice key:", key)

# 2. Ask for the money. Put your own address here: that is where it goes.
payment = critorino("payments", key, {
    "reference": "ORDER-1042",
    "amount": "25.00",
    "accept": [{"network": "BASE", "coin": "USDC", "address": "0x927FcC1d1860E22448E7031cd74D47695178eADA"}],
}, once="order-1042")
print("Send your customer here:", payment["checkoutUrl"])

# 3. With a practice key you can play the customer.
critorino(f"payments/{payment['id']}/simulate", key, {"as": "paid"})

# 4. Has it been paid? In your app a webhook tells you, so there is no need to keep asking.
print("Status:", critorino(f"payments/{payment['id']}", key)["status"])

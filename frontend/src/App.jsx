import { useCallback, useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function App() {
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState({});
  const [order, setOrder] = useState(null); // { order_id, total }
  const [payKey, setPayKey] = useState(null);
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState("");

  const say = (text, error = false) => setMsg({ text, error });

  const fetchMenu = useCallback(async () => {
    try {
      const res = await fetch(`${API}/menu`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setMenu(data);
    } catch (e) {
      say(`Could not load menu: ${e.message}`, true);
    }
  }, []);

  useEffect(() => { fetchMenu(); }, [fetchMenu]);

  const changeQty = (id, delta, max) =>
    setCart((c) => {
      const next = Math.min(max, Math.max(0, (c[id] || 0) + delta));
      return { ...c, [id]: next };
    });

  const cartTotal = menu.reduce((sum, m) => sum + m.price * (cart[m.id] || 0), 0);
  const cartCount = Object.values(cart).reduce((a, b) => a + b, 0);

  async function placeOrder() {
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([item_id, qty]) => ({ item_id, qty }));
    if (!items.length) return say("Your cart is empty", true);
    if (address.trim().length < 5) return say("Enter a delivery address (at least 5 characters)", true);

    setBusy(true);
    try {
      const res = await fetch(`${API}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, address }),
      });
      const data = await res.json();
      if (!res.ok) {
        say(data.detail, true);
        setCart({});       // clear the cart so stale quantities don't stay
        fetchMenu();       // refresh stock so the UI shows what's gone
        return;
      }
      setOrder(data);
      setPayKey(crypto.randomUUID()); // one key per payment attempt
      say(`Order placed. Total ₹${data.total}. Please pay.`);
    } catch (e) {
      say(`Network error: ${e.message}`, true);
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setBusy(true);
    try {
      const res = await fetch(`${API}/orders/${order.order_id}/pay`, {
        method: "POST",
        headers: { "Idempotency-Key": payKey },
      });
      const data = await res.json();
      if (!res.ok) return say(data.detail, true);

      if (data.status === "SUCCESS") {
        say("Payment successful! Your order is confirmed.");
        setCart({});
        setOrder(null);
        setPayKey(null);
      } else {
        // Payment failed: stock was released on the server. Let the user start over.
        say("Payment failed. Stock has been released, so you can try again.", true);
        setCart({});
        setOrder(null);
        setPayKey(null);
      }
      fetchMenu();
    } catch (e) {
      say(`Network error: ${e.message}. Press Pay again to retry safely.`, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <h1>FastFork</h1>
      <p className="subtitle">Fresh food, delivered in Mumbai</p>

      {msg.text && <div className={`notice ${msg.error ? "error" : ""}`}>{msg.text}</div>}

      {menu.map((m) => {
        const qty = cart[m.id] || 0;
        const soldOut = m.stock === 0;
        return (
          <div className="card" key={m.id}>
            <div>
              <strong>{m.name}</strong> · ₹{m.price}
              <div className="muted">
                {soldOut ? <span className="out">Out of stock</span> : `${m.stock} left`}
              </div>
            </div>
            <div className="qty">
              <button disabled={!!order || busy || qty === 0} onClick={() => changeQty(m.id, -1, m.stock)}>−</button>
              <span>{qty}</span>
              <button disabled={!!order || busy || soldOut || qty >= m.stock} onClick={() => changeQty(m.id, 1, m.stock)}>+</button>
            </div>
          </div>
        );
      })}

      <input
        className="address"
        placeholder="Delivery address"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        disabled={!!order || busy}
      />

      <div className="summary">Cart ({cartCount} items): ₹{cartTotal}</div>

      <div style={{ marginTop: 16 }}>
        {!order ? (
          <button className="primary" onClick={placeOrder} disabled={busy || cartCount === 0}>
            Place order
          </button>
        ) : (
          <button className="primary" onClick={pay} disabled={busy}>
            Pay ₹{order.total}
          </button>
        )}
      </div>
    </div>
  );
}

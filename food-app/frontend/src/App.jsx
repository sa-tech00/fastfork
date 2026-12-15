import { useEffect, useState } from "react";

const API = "http://localhost:8000";

export default function App() {
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState({});
  const [orderId, setOrderId] = useState(null);
  const [payKey, setPayKey] = useState(null);
  const [msg, setMsg] = useState("");

  const fetchMenu = () =>
    fetch(`${API}/menu`)
      .then((r) => r.json())
      .then(setMenu)
      .catch(() => setMsg("Could not load menu"));

  useEffect(() => { fetchMenu(); }, []);

  const change = (id, delta) =>
    setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) + delta) }));

  const total = menu.reduce((sum, m) => sum + m.price * (cart[m.id] || 0), 0);

  async function placeOrder() {
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([item_id, qty]) => ({ item_id, qty }));
    if (!items.length) return setMsg("Cart is empty");

    const res = await fetch(`${API}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, address: "Demo address, Mumbai" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.detail);
      fetchMenu(); // refresh stock so the UI shows what's gone
      return;
    }
    setOrderId(data.order_id);
    setPayKey(crypto.randomUUID()); // one key per payment attempt
    setMsg(`Order placed. Total ₹${data.total}. Please pay.`);
  }

  async function pay() {
    const res = await fetch(`${API}/orders/${orderId}/pay`, {
      method: "POST",
      headers: { "Idempotency-Key": payKey },
    });
    const data = await res.json();
    if (!res.ok) return setMsg(data.detail);
    if (data.status === "SUCCESS") {
      setMsg("Payment successful! Order confirmed.");
      setCart({});
      setOrderId(null);
    } else {
      setMsg("Payment failed. Stock released, try again.");
      setOrderId(null);
    }
    fetchMenu();
  }

  return (
    <div style={{ maxWidth: 600, margin: "40px auto", fontFamily: "sans-serif" }}>
      <h1>Food Order</h1>
      {msg && <p><b>{msg}</b></p>}

      {menu.map((m) => (
        <div key={m.id} style={{ display: "flex", justifyContent: "space-between", padding: 8, borderBottom: "1px solid #ddd" }}>
          <div>
            <b>{m.name}</b> — ₹{m.price}
            {m.stock === 0 ? <span style={{ color: "red" }}> (Out of stock)</span> : <small> ({m.stock} left)</small>}
          </div>
          <div>
            <button disabled={!!orderId || m.stock === 0} onClick={() => change(m.id, -1)}>−</button>
            <span style={{ margin: "0 8px" }}>{cart[m.id] || 0}</span>
            <button disabled={!!orderId || m.stock === 0 || (cart[m.id] || 0) >= m.stock} onClick={() => change(m.id, 1)}>+</button>
          </div>
        </div>
      ))}

      <h3>Total: ₹{total}</h3>
      {!orderId ? (
        <button onClick={placeOrder} disabled={total === 0}>Place order</button>
      ) : (
        <button onClick={pay}>Pay ₹{total}</button>
      )}
    </div>
  );
}

import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || '';
const WS_URL = import.meta.env.VITE_WS_URL || `ws://${window.location.hostname}:5000`;

const fmt = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 });

function Toasts({ items }) {
  return (
    <div className="toasts">
      {items.map(t => <div key={t.id} className={`toast t-${t.type}`}>{t.msg}</div>)}
    </div>
  );
}

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const url = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email: form.email, password: form.password } : { ...form };
      const { data } = await axios.post(`${API_URL}${url}`, body);
      localStorage.setItem('pex_token', data.token);
      axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
      onAuth(data.token, data.user);
    } catch (err) { setError(err.response?.data?.message || 'Error'); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1 className="auth-brand">PEX</h1>
        <p className="auth-sub">Personal Exchange Platform</p>
        <div className="toggle-row">
          <button className={`toggle ${mode === 'login' ? 'on' : ''}`} onClick={() => { setMode('login'); setError(''); }}>Login</button>
          <button className={`toggle ${mode === 'register' ? 'on' : ''}`} onClick={() => { setMode('register'); setError(''); }}>Register</button>
        </div>
        <form onSubmit={submit} className="auth-form">
          {mode === 'register' && <input className="inp" placeholder="Username" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} required />}
          <input className="inp" type="email" placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
          <input className="inp" type="password" placeholder="Password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required minLength={6} />
          {error && <p className="err">{error}</p>}
          <button className="btn primary full">{loading ? '...' : mode === 'login' ? 'Sign In' : 'Sign Up'}</button>
        </form>
        {mode === 'register' && <p className="note">Start with $10,000 balance</p>}
      </div>
    </div>
  );
}

function Dashboard({ user: init, token, onLogout }) {
  const [user, setUser] = useState(init);
  const [stocks, setStocks] = useState([]);
  const [prices, setPrices] = useState({});
  const [wsStatus, setWsStatus] = useState('connecting');
  const [toasts, setToasts] = useState([]);
  const [tradeTicker, setTradeTicker] = useState('');
  const [tradeQty, setTradeQty] = useState('');
  const [newStock, setNewStock] = useState({ ticker: '', price: '', description: '' });
  const [newPrice, setNewPrice] = useState('');
  const [busy, setBusy] = useState('');
  const tid = useRef(0);

  const toast = useCallback((msg, type = 'info') => {
    const id = ++tid.current;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3000);
  }, []);

  const portfolio = user?.portfolio || {};
  const wallet = user?.walletBalance || 0;
  const myStock = stocks.find(s => s.ownerUsername === user?.username);

  const fetchStocks = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/stocks`);
      setStocks(data);
      const p = {};
      data.forEach(s => p[s.ticker] = s.price);
      setPrices(p);
    } catch {}
  }, []);

  const fetchMe = useCallback(async () => {
    try { const { data } = await axios.get(`${API_URL}/api/auth/me`); setUser(data); } catch {}
  }, []);

  useEffect(() => {
    if (!token) return;
    let ws, retry;
    function connect() {
      setWsStatus('connecting');
      ws = new WebSocket(WS_URL, [token]);
      ws.onopen = () => setWsStatus('connected');
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'TICKER_UPDATE') {
            setPrices(p => ({ ...p, [msg.payload.ticker]: msg.payload.price }));
            setStocks(p => p.map(s => s.ticker === msg.payload.ticker ? { ...s, price: msg.payload.price } : s));
          }
        } catch {}
      };
      ws.onclose = (e) => { setWsStatus('disconnected'); if (e.code !== 1000) retry = setTimeout(connect, 3000); };
      ws.onerror = () => ws.close();
    }
    connect();
    return () => { clearTimeout(retry); ws?.close(); };
  }, [token]);

  useEffect(() => { fetchStocks(); fetchMe(); }, [fetchStocks, fetchMe]);

  const invested = Object.entries(portfolio).reduce((s, [t, n]) => s + (prices[t] || 0) * n, 0);
  const netWorth = wallet + invested;

  async function trade(action) {
    if (!tradeTicker || !tradeQty) return;
    setBusy(action);
    try {
      const { data } = await axios.post(`${API_URL}/api/trades/${action}`, { ticker: tradeTicker, shares: parseInt(tradeQty) });
      toast(data.message, 'success');
      setUser(p => ({ ...p, walletBalance: data.walletBalance, portfolio: data.portfolio }));
    } catch (err) { toast(err.response?.data?.message || 'Failed', 'error'); }
    finally { setBusy(''); }
  }

  async function createStock(e) {
    e.preventDefault(); setBusy('create');
    try {
      const { data } = await axios.post(`${API_URL}/api/stocks`, { ticker: newStock.ticker.toUpperCase(), price: parseFloat(newStock.price), description: newStock.description });
      toast(`$${data.ticker} listed!`, 'success');
      setNewStock({ ticker: '', price: '', description: '' });
      fetchStocks();
    } catch (err) { toast(err.response?.data?.message || 'Failed', 'error'); }
    finally { setBusy(''); }
  }

  async function updatePrice(e) {
    e.preventDefault(); if (!myStock) return; setBusy('price');
    try {
      const { data } = await axios.patch(`${API_URL}/api/stocks/${myStock.ticker}/price`, { price: parseFloat(newPrice) });
      toast(`Updated to ${fmt(data.price)}`, 'success');
      setNewPrice(''); fetchStocks();
    } catch (err) { toast(err.response?.data?.message || 'Failed', 'error'); }
    finally { setBusy(''); }
  }

  const holdings = Object.entries(portfolio).filter(([, n]) => n > 0);

  return (
    <>
      <Toasts items={toasts} />

      <header className="bar">
        <div className="bar-left">
          <span className="brand">PEX</span>
          <span className={`status s-${wsStatus}`}><i />{wsStatus === 'connected' ? 'Live' : wsStatus === 'connecting' ? '...' : 'Offline'}</span>
        </div>
        <div className="bar-stats">
          <div className="bstat"><small>Wallet</small><strong>{fmt(wallet)}</strong></div>
          <div className="bstat"><small>Invested</small><strong>{fmt(invested)}</strong></div>
          <div className="bstat highlight"><small>Net Worth</small><strong>{fmt(netWorth)}</strong></div>
        </div>
        <div className="bar-right">
          <span className="uname">@{user?.username}</span>
          <button className="btn outline sm" onClick={onLogout}>Logout</button>
        </div>
      </header>

      <main className="page">
        <div className="grid-3">

          <section className="box">
            <span className="tag blue">Your Stock</span>
            {myStock ? (
              <>
                <div className="my-head">
                  <span className="my-ticker">${myStock.ticker}</span>
                  <span className="my-price">{fmt(prices[myStock.ticker] ?? myStock.price)}</span>
                </div>
                {myStock.description && <p className="desc">{myStock.description}</p>}
                <form className="row-form" onSubmit={updatePrice}>
                  <input className="inp" type="number" step="0.01" min="0.01" placeholder="New price" value={newPrice} onChange={e => setNewPrice(e.target.value)} />
                  <button className="btn primary" disabled={busy === 'price' || !newPrice}>{busy === 'price' ? '...' : 'Set'}</button>
                </form>
              </>
            ) : (
              <form className="col-form" onSubmit={createStock}>
                <input className="inp" placeholder="Ticker (ABC)" maxLength={6} value={newStock.ticker} onChange={e => setNewStock({ ...newStock, ticker: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} required />
                <input className="inp" type="number" step="0.01" min="0.01" placeholder="Price" value={newStock.price} onChange={e => setNewStock({ ...newStock, price: e.target.value })} required />
                <input className="inp" placeholder="Description" maxLength={200} value={newStock.description} onChange={e => setNewStock({ ...newStock, description: e.target.value })} />
                <button className="btn primary full" disabled={busy === 'create' || !newStock.ticker || !newStock.price}>{busy === 'create' ? '...' : 'Issue Stock'}</button>
              </form>
            )}
          </section>

          <section className="box">
            <span className="tag green">Trade</span>
            <div className="col-form">
              <select className="sel" value={tradeTicker} onChange={e => setTradeTicker(e.target.value)}>
                <option value="">Pick a stock</option>
                {stocks.map(s => <option key={s.ticker} value={s.ticker}>{s.ticker} — {fmt(prices[s.ticker] ?? s.price)}</option>)}
              </select>
              <input className="inp" type="number" min="1" placeholder="Shares" value={tradeQty} onChange={e => setTradeQty(e.target.value)} />
              {tradeTicker && tradeQty && prices[tradeTicker] && (
                <p className="dim sm-text">= {fmt(prices[tradeTicker] * parseInt(tradeQty || 0))}</p>
              )}
              <div className="btn-pair">
                <button className="btn green full" disabled={busy === 'buy' || !tradeTicker || !tradeQty} onClick={() => trade('buy')}>{busy === 'buy' ? '...' : 'Buy'}</button>
                <button className="btn red full" disabled={busy === 'sell' || !tradeTicker || !tradeQty} onClick={() => trade('sell')}>{busy === 'sell' ? '...' : 'Sell'}</button>
              </div>
            </div>
          </section>

          <section className="box">
            <span className="tag purple">Holdings</span>
            {holdings.length === 0 ? <p className="dim">No shares yet</p> : (
              <div className="holdings">
                {holdings.map(([ticker, shares]) => {
                  const lp = prices[ticker] || 0;
                  return (
                    <div key={ticker} className="hrow">
                      <span className="hticker">${ticker}</span>
                      <span className="dim">{shares} × {fmt(lp)}</span>
                      <span className="hval">{fmt(lp * shares)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <section className="box full-box">
          <div className="box-head">
            <span className="tag">All Stocks <span className="dim">({stocks.length})</span></span>
            <button className="btn outline sm" onClick={fetchStocks}>Refresh</button>
          </div>
          {stocks.length === 0 ? <p className="dim">No stocks listed yet</p> : (
            <table className="tbl">
              <thead><tr><th>Ticker</th><th>Owner</th><th>Price</th><th>Description</th></tr></thead>
              <tbody>
                {stocks.map(s => {
                  const lp = prices[s.ticker] ?? s.price;
                  const own = s.ownerUsername === user?.username;
                  return (
                    <tr key={s.ticker} className={own ? 'own-row' : ''}>
                      <td><span className="pill-ticker">${s.ticker}</span></td>
                      <td className="dim">@{s.ownerUsername}</td>
                      <td className="price-cell">{fmt(lp)}</td>
                      <td className="dim desc-td">{s.description || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('pex_token'));
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!token) { setReady(true); return; }
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    axios.get(`${API_URL}/api/auth/me`)
      .then(({ data }) => setUser(data))
      .catch(() => { localStorage.removeItem('pex_token'); setToken(null); })
      .finally(() => setReady(true));
  }, [token]);

  if (!ready) return <div className="auth-page"><div className="auth-card"><h1 className="auth-brand">PEX</h1><p className="dim" style={{ textAlign: 'center' }}>Loading...</p></div></div>;
  if (!token || !user) return <AuthScreen onAuth={(t, u) => { setToken(t); setUser(u); }} />;
  return <Dashboard user={user} token={token} onLogout={() => { localStorage.removeItem('pex_token'); setToken(null); setUser(null); }} />;
}

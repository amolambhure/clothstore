import { useEffect, useState } from 'react'
import './App.css'

const API = (import.meta.env.VITE_API_URL || (
  typeof window !== 'undefined' && window.location.hostname.endsWith('.pages.dev')
    ? 'https://mahavir-cloth-api.onrender.com/api/v1'
    : '/api/v1'
)).replace(/\/$/, '')

async function api(path, options = {}) {
  const token = localStorage.getItem('cloth_token')
  const headers = { 'Content-Type': 'application/json', ...options.headers }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 405) throw new Error('Backend API is not connected. Please deploy the FastAPI server.')
    throw new Error(data.detail || `Request failed (${response.status})`)
  }
  return data
}

const icons = {
  Dashboard: '◫', Products: '▦', Purchases: '▤', Sales: '▣', Customers: '♙',
  Suppliers: '♟', Payments: '₹', Reports: '⌁', Expenses: '◆',
}

function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cloth_user') || 'null') } catch { return null }
  })
  const [checkingSession, setCheckingSession] = useState(true)
  const [active, setActive] = useState('Sales')
  const [products, setProducts] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [customers, setCustomers] = useState([])
  const [stock, setStock] = useState([])
  const [accounts, setAccounts] = useState(null)
  const [profit, setProfit] = useState(null)
  const [bills, setBills] = useState([])
  const [purchases, setPurchases] = useState([])
  const [customerReport, setCustomerReport] = useState([])
  const [supplierReport, setSupplierReport] = useState([])
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(false)

  async function refresh() {
    setLoading(true)
    try {
      const storedUser = JSON.parse(localStorage.getItem('cloth_user') || 'null')
      const isAdmin = (storedUser?.role || user?.role) === 'admin'
      const endpoints = isAdmin
        ? [api('/products'), api('/suppliers'), api('/customers'), api('/reports/stock'), api('/reports/accounts'), api('/reports/profit-loss'), api('/sales'), api('/purchase-orders'), api('/reports/customers'), api('/reports/suppliers')]
        : [api('/products'), api('/suppliers'), api('/customers'), api('/sales'), api('/purchase-orders')]
      const data = await Promise.all(endpoints)
      setProducts(data[0]); setSuppliers(data[1]); setCustomers(data[2])
      if (isAdmin) {
        setStock(data[3]); setAccounts(data[4]); setProfit(data[5]); setBills(data[6]); setPurchases(data[7]); setCustomerReport(data[8]); setSupplierReport(data[9])
      } else {
        setBills(data[3]); setPurchases(data[4])
      }
    } catch (error) {
      setToast(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!localStorage.getItem('cloth_token')) {
      setCheckingSession(false)
      return
    }
    api('/auth/me')
      .then(me => { setUser(me); localStorage.setItem('cloth_user', JSON.stringify(me)); setCheckingSession(false); refresh() })
      .catch(() => { localStorage.removeItem('cloth_token'); localStorage.removeItem('cloth_user'); setUser(null); setCheckingSession(false) })
  }, [])

  function notify(message) {
    setToast(message)
    setTimeout(() => setToast(''), 3000)
  }

  const nav = user?.role === 'admin'
    ? ['Dashboard', 'Products', 'Purchases', 'Sales', 'Customers', 'Suppliers', 'Payments', 'Expenses', 'Reports']
    : ['Purchases', 'Sales']

  if (checkingSession) {
    return <div className="login-page"><div className="login-card"><h2>Loading…</h2></div></div>
  }

  if (!user) {
    return <LoginScreen onLogin={(loggedUser, token) => {
      localStorage.setItem('cloth_token', token)
      localStorage.setItem('cloth_user', JSON.stringify(loggedUser))
      setUser(loggedUser)
      setActive(loggedUser.role === 'admin' ? 'Dashboard' : 'Sales')
      setTimeout(() => refresh(), 0)
    }} />
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">MC</div><div><strong>Mahavir Cloth</strong><small>&amp; Readymade Shop</small></div></div>
        <nav>
          {nav.map(item => <button key={item} className={active === item ? 'nav-item active' : 'nav-item'} onClick={() => setActive(item)}>
            <span className="nav-icon">{icons[item]}</span>{item}
          </button>)}
        </nav>
        <div className="sidebar-footer"><div className="avatar">AM</div><div><strong>Admin</strong><small>Owner account</small></div></div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div><p className="eyebrow">CLOTH SHOP MANAGEMENT</p><h1>{active}</h1></div>
          <div className="top-actions"><span className="api-status"><i /> {user.name} · {user.role}</span><button className="icon-button" onClick={refresh} title="Refresh">↻</button><button className="logout-button" onClick={() => { localStorage.removeItem('cloth_token'); localStorage.removeItem('cloth_user'); setUser(null) }}>Logout</button></div>
        </header>

        {loading && <div className="loading-line" />}
        {toast && <div className="toast">{toast}</div>}

        {active === 'Dashboard' && <Dashboard stock={stock} accounts={accounts} profit={profit} products={products} />}
        {active === 'Products' && <ProductsView products={products} refresh={refresh} notify={notify} />}
        {active === 'Purchases' && <PurchasesView suppliers={suppliers} products={products} purchases={purchases} refresh={refresh} notify={notify} />}
        {active === 'Sales' && <SalesView customers={customers} products={products} bills={bills} refresh={refresh} notify={notify} />}
        {active === 'Customers' && <CustomersView customers={customers} customerReport={customerReport} refresh={refresh} notify={notify} />}
        {active === 'Suppliers' && <SuppliersView suppliers={suppliers} supplierReport={supplierReport} refresh={refresh} notify={notify} />}
        {active === 'Payments' && <PaymentsView customers={customers} suppliers={suppliers} refresh={refresh} notify={notify} />}
        {active === 'Expenses' && <ExpensesView refresh={refresh} notify={notify} />}
        {active === 'Reports' && <ReportsView stock={stock} accounts={accounts} profit={profit} customerReport={customerReport} supplierReport={supplierReport} bills={bills} purchases={purchases} />}
      </main>
    </div>
  )
}

function Dashboard({ stock, accounts, profit, products }) {
  const lowStock = stock.filter(item => item.low_stock).length
  const stockValue = stock.reduce((sum, item) => sum + Number(item.stock_value || 0), 0)
  return <>
    <div className="stats-grid">
      <StatCard label="Stock Value" value={`₹${stockValue.toLocaleString('en-IN')}`} detail={`${products.length} products`} tone="blue" />
      <StatCard label="Sales Receivable" value={`₹${Number(accounts?.credit_receivable || 0).toLocaleString('en-IN')}`} detail="Customer credit" tone="amber" />
      <StatCard label="Net Profit" value={`₹${Number(profit?.net_profit || 0).toLocaleString('en-IN')}`} detail="After expenses" tone="green" />
      <StatCard label="Low Stock" value={lowStock} detail="Items need reorder" tone="red" />
    </div>
    <div className="dashboard-grid">
      <section className="panel wide"><div className="panel-head"><div><p className="eyebrow">INVENTORY</p><h2>Stock overview</h2></div></div><DataTable columns={['Product', 'SKU', 'Stock', 'Value']} rows={stock.slice(0, 8).map(p => [p.name, p.sku, `${p.stock_quantity} pcs`, `₹${Number(p.stock_value).toLocaleString('en-IN')}`])} /></section>
      <section className="panel"><div className="panel-head"><div><p className="eyebrow">PERFORMANCE</p><h2>Profit summary</h2></div></div>
        <div className="profit-list">
          <Metric label="Sales revenue" value={profit?.sales_revenue} /><Metric label="Cost of goods" value={profit?.cost_of_goods_sold} /><Metric label="Expenses" value={profit?.expenses} /><Metric label="Gross profit" value={profit?.gross_profit} highlight />
        </div>
      </section>
    </div>
  </>
}

function StatCard({ label, value, detail, tone }) {
  return <section className={`stat-card ${tone}`}><p>{label}</p><strong>{value}</strong><small>{detail}</small></section>
}
function Metric({ label, value, highlight }) { return <div className={highlight ? 'metric highlight' : 'metric'}><span>{label}</span><strong>₹{Number(value || 0).toLocaleString('en-IN')}</strong></div> }

function DataTable({ columns, rows }) {
  return <div className="table-wrap"><table><thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>) : <tr><td colSpan={columns.length} className="empty">No records found</td></tr>}</tbody></table></div>
}

function PanelForm({ title, description, children }) {
  return <section className="panel form-panel"><div className="panel-head"><div><p className="eyebrow">MANAGEMENT</p><h2>{title}</h2>{description && <p className="panel-description">{description}</p>}</div></div>{children}</section>
}

function ProductsView({ products, refresh, notify }) {
  const [form, setForm] = useState({ sku: '', name: '', category: '', size: '', purchase_price: '', selling_price: '', stock_quantity: '', reorder_level: 5 })
  async function submit(e) { e.preventDefault(); try { await api('/products', { method: 'POST', body: JSON.stringify({...form, purchase_price:Number(form.purchase_price), selling_price:Number(form.selling_price), stock_quantity:Number(form.stock_quantity), reorder_level:Number(form.reorder_level)}) }); notify('Product added successfully'); setForm({ sku:'', name:'', category:'', size:'', purchase_price:'', selling_price:'', stock_quantity:'', reorder_level:5 }); refresh() } catch(e) { notify(e.message) } }
  return <div className="view-grid"><PanelForm title="Add product" description="Create a new item and set its pricing and size."><form className="form" onSubmit={submit}><div className="form-grid"><Field label="SKU" value={form.sku} onChange={v=>setForm({...form, sku:v})} required/><Field label="Product name" value={form.name} onChange={v=>setForm({...form, name:v})} required/><Field label="Category" value={form.category} onChange={v=>setForm({...form, category:v})}/><Field label="Size" value={form.size} onChange={v=>setForm({...form, size:v})}/><Field label="Purchase price" type="number" value={form.purchase_price} onChange={v=>setForm({...form, purchase_price:v})} required/><Field label="Selling price" type="number" value={form.selling_price} onChange={v=>setForm({...form, selling_price:v})} required/><Field label="Opening stock" type="number" value={form.stock_quantity} onChange={v=>setForm({...form, stock_quantity:v})} /></div><button className="primary-button">Add product</button></form></PanelForm><section className="panel"><div className="panel-head"><h2>All products</h2><span className="count-badge">{products.length}</span></div><DataTable columns={['Name','SKU','Size','Stock','Selling price']} rows={products.map(p=>[p.name,p.sku,p.size||'—',`${p.stock_quantity} pcs`,`₹${p.selling_price}`])}/></section></div>
}

function CustomersView({ customers, customerReport, refresh, notify }) {
  const [form,setForm]=useState({name:'',phone:'',email:'',address:''})
  const [selectedId,setSelectedId]=useState('')
  const [detail,setDetail]=useState(null)
  const [reportLoading,setReportLoading]=useState(false)

  async function submit(e){
    e.preventDefault()
    try{
      const created=await api('/customers',{method:'POST',body:JSON.stringify(form)})
      notify('Customer saved')
      setForm({name:'',phone:'',email:'',address:''})
      await refresh()
      setSelectedId(String(created.id))
      await viewCustomer(created.id)
    }catch(e){notify(e.message)}
  }

  async function viewCustomer(id){
    if(!id) { setDetail(null); return }
    setReportLoading(true)
    try { setDetail(await api(`/reports/customers/${id}`)) }
    catch(e){ notify(e.message); setDetail(null) }
    finally { setReportLoading(false) }
  }

  useEffect(()=>{
    if(!selectedId && customerReport?.length) {
      setSelectedId(String(customerReport[0].id))
      viewCustomer(customerReport[0].id)
    }
  },[customerReport])

  return <>
    <div className="view-grid">
      <PanelForm title="Add customer">
        <form className="form" onSubmit={submit}><div className="form-grid"><Field label="Customer name" value={form.name} onChange={v=>setForm({...form,name:v})} required/><Field label="Phone" value={form.phone} onChange={v=>setForm({...form,phone:v})}/><Field label="Email" type="email" value={form.email} onChange={v=>setForm({...form,email:v})}/><Field label="Address" value={form.address} onChange={v=>setForm({...form,address:v})}/></div><button className="primary-button">Save customer</button></form>
      </PanelForm>
      <PanelForm title="Customer bill & balance" description="Select a customer to view every bill and remaining amount.">
        <div className="form"><Select label="Customer" value={selectedId} onChange={value=>{setSelectedId(value);viewCustomer(value)}} options={customers.map(c=>[c.id,c.name])}/>{reportLoading&&<p className="panel-description">Loading customer report…</p>}</div>
      </PanelForm>
    </div>

    <section className="panel report-table">
      <div className="panel-head"><div><p className="eyebrow">CUSTOMER REPORT</p><h2>{detail?detail.customer.name:'Select a customer'}</h2></div>{detail&&<div className="detail-summary"><b>Total: ₹{Number(detail.summary.total_billed).toLocaleString('en-IN')}</b><b>Paid: ₹{Number(detail.summary.paid_amount).toLocaleString('en-IN')}</b><b>Remaining: ₹{Number(detail.summary.balance_due).toLocaleString('en-IN')}</b></div>}</div>
      <DataTable columns={['Bill','Date','Total','Paid','Remaining','Status','Print']} rows={detail?detail.bills.map(b=>[b.bill_number,new Date(b.bill_date).toLocaleDateString('en-IN'),`₹${Number(b.total_amount).toLocaleString('en-IN')}`,`₹${Number(b.paid_amount).toLocaleString('en-IN')}`,`₹${Number(b.balance_due).toLocaleString('en-IN')}`,b.status,<button className="table-button" onClick={()=>printBill(b.id)}>Print</button>]):[]}/>
    </section>
  </>
}

function SuppliersView({ suppliers, supplierReport, refresh, notify }) {
  const [form,setForm]=useState({name:'',phone:'',email:'',address:''})
  const [selectedId,setSelectedId]=useState('')
  const [detail,setDetail]=useState(null)
  const [reportLoading,setReportLoading]=useState(false)

  async function submit(e){
    e.preventDefault()
    try{
      const created=await api('/suppliers',{method:'POST',body:JSON.stringify(form)})
      notify('Supplier saved')
      setForm({name:'',phone:'',email:'',address:''})
      await refresh()
      setSelectedId(String(created.id))
      await viewSupplier(created.id)
    }catch(e){notify(e.message)}
  }

  async function viewSupplier(id){
    if(!id) { setDetail(null); return }
    setReportLoading(true)
    try { setDetail(await api(`/reports/suppliers/${id}`)) }
    catch(e){ notify(e.message); setDetail(null) }
    finally { setReportLoading(false) }
  }

  useEffect(()=>{
    if(!selectedId && supplierReport?.length) {
      setSelectedId(String(supplierReport[0].id))
      viewSupplier(supplierReport[0].id)
    }
  },[supplierReport])

  return <>
    <div className="view-grid">
      <PanelForm title="Add supplier">
        <form className="form" onSubmit={submit}><div className="form-grid"><Field label="Supplier name" value={form.name} onChange={v=>setForm({...form,name:v})} required/><Field label="Phone" value={form.phone} onChange={v=>setForm({...form,phone:v})}/><Field label="Email" type="email" value={form.email} onChange={v=>setForm({...form,email:v})}/><Field label="Address" value={form.address} onChange={v=>setForm({...form,address:v})}/></div><button className="primary-button">Save supplier</button></form>
      </PanelForm>
      <PanelForm title="Supplier purchase & balance" description="Select a supplier to view every purchase order and remaining amount.">
        <div className="form"><Select label="Supplier" value={selectedId} onChange={value=>{setSelectedId(value);viewSupplier(value)}} options={suppliers.map(s=>[s.id,s.name])}/>{reportLoading&&<p className="panel-description">Loading supplier report…</p>}</div>
      </PanelForm>
    </div>

    <section className="panel report-table">
      <div className="panel-head"><div><p className="eyebrow">SUPPLIER REPORT</p><h2>{detail?detail.supplier.name:'Select a supplier'}</h2></div>{detail&&<div className="detail-summary"><b>Purchased: ₹{Number(detail.summary.purchase_amount).toLocaleString('en-IN')}</b><b>Paid: ₹{Number(detail.summary.paid_amount).toLocaleString('en-IN')}</b><b>Remaining: ₹{Number(detail.summary.balance_due).toLocaleString('en-IN')}</b></div>}</div>
      <DataTable columns={['Order','Date','Amount','Status','Print']} rows={detail?detail.purchase_orders.map(o=>[o.order_number,new Date(o.order_date).toLocaleDateString('en-IN'),`₹${Number(o.total_amount).toLocaleString('en-IN')}`,o.status,<button className="table-button" onClick={()=>printPurchase(o.id)}>Print</button>]):[]}/>
    </section>
  </>
}

function PurchasesView({ suppliers, products, purchases, refresh, notify }) {
  const [form,setForm]=useState({supplier_id:'',order_number:'',product_id:'',quantity:'',purchase_price:''})
  const [receiveRef,setReceiveRef]=useState('')
  useEffect(()=>{api('/next-numbers').then(n=>setForm(f=>({...f,order_number:n.purchase_order}))).catch(()=>{})},[])
  async function submit(e){e.preventDefault();try{const created=await api('/purchase-orders',{method:'POST',body:JSON.stringify({supplier_id:Number(form.supplier_id),order_number:form.order_number||null,items:[{product_id:Number(form.product_id),quantity:Number(form.quantity),purchase_price:Number(form.purchase_price)}]})});notify(`Purchase order ${created.order_number} created`);setForm({supplier_id:'',order_number:'',product_id:'',quantity:'',purchase_price:''});refresh();const next=await api('/next-numbers');setForm(f=>({...f,order_number:next.purchase_order}))}catch(e){notify(e.message)}}
  async function receive(e){e.preventDefault();try{if(!receiveRef){notify('Select a purchase order');return};await api(`/purchase-orders/${encodeURIComponent(receiveRef)}/receive`,{method:'POST'});notify('Stock received successfully');setReceiveRef('');refresh()}catch(e){notify(e.message)}}
  const selectedProduct=products.find(p=>String(p.id)===String(form.product_id))
  const pendingOrders=purchases.filter(p=>p.status !== 'received').map(p=>[p.order_number,p.order_number])
  return <><div className="view-grid"><PanelForm title="Create purchase order" description="The purchase order number is generated automatically."><form className="form" onSubmit={submit}><div className="form-grid"><Select label="Supplier" value={form.supplier_id} onChange={v=>setForm({...form,supplier_id:v})} options={suppliers.map(s=>[s.id,s.name])}/><Field label="Order number (auto)" value={form.order_number} onChange={v=>setForm({...form,order_number:v})}/><Select label="Product" value={form.product_id} onChange={v=>setForm({...form,product_id:v})} options={products.map(p=>[p.id,p.name])}/><Field label="Size" value={selectedProduct?.size||''} onChange={()=>{}}/><Field label="Quantity" type="number" value={form.quantity} onChange={v=>setForm({...form,quantity:v})} required/><Field label="Purchase price" type="number" value={form.purchase_price} onChange={v=>setForm({...form,purchase_price:v})} required/></div><button className="primary-button">Create order</button></form></PanelForm><PanelForm title="Receive stock" description="Select the purchase order and receive the full quantity."><form className="form" onSubmit={receive}><Select label="Purchase order" value={receiveRef} onChange={setReceiveRef} options={pendingOrders}/><button className="primary-button">Receive order</button></form></PanelForm></div><section className="panel report-table"><div className="panel-head"><div><p className="eyebrow">PURCHASE REPORT</p><h2>Purchase orders</h2></div></div><DataTable columns={['Order','Date','Supplier','Size','Amount','Status','Receive','Print']} rows={purchases.map(p=>[p.order_number,new Date(p.order_date).toLocaleDateString('en-IN'),p.supplier_name,p.size||'—',`₹${Number(p.total_amount).toLocaleString('en-IN')}`,p.status,p.status==='received'?<span>Received</span>:<button className="table-button" onClick={receive}>Receive</button>,<button className="table-button" onClick={()=>printPurchase(p.id)}>Print</button>])}/></section></>
}

function SalesView({ customers, products, bills, refresh, notify }) {
  const [form,setForm]=useState({bill_number:'',customer_id:'',product_id:'',quantity:'',unit_price:'',paid_amount:'',discount:'',gst_percent:''})
  useEffect(()=>{api('/next-numbers').then(n=>setForm(f=>({...f,bill_number:n.bill}))).catch(()=>{})},[])
  const selectedProduct=products.find(p=>String(p.id)===String(form.product_id))
  async function submit(e){e.preventDefault();try{const created=await api('/sales',{method:'POST',body:JSON.stringify({bill_number:form.bill_number||null,customer_id:form.customer_id?Number(form.customer_id):null,paid_amount:Number(form.paid_amount||0),discount:Number(form.discount||0),gst_percent:Number(form.gst_percent||0),items:[{product_id:Number(form.product_id),quantity:Number(form.quantity),unit_price:form.unit_price?Number(form.unit_price):null}]})});notify(`Bill ${created.bill_number} created`);printBill(created.id);setForm({bill_number:'',customer_id:'',product_id:'',quantity:'',unit_price:'',paid_amount:'',discount:'',gst_percent:''});refresh();const next=await api('/next-numbers');setForm(f=>({...f,bill_number:next.bill}))}catch(e){notify(e.message)}}
  return <><PanelForm title="Create sale bill" description="The bill number is generated automatically."><form className="form wide-form" onSubmit={submit}><div className="form-grid"><Field label="Bill number (auto)" value={form.bill_number} onChange={v=>setForm({...form,bill_number:v})}/><Select label="Customer" value={form.customer_id} onChange={v=>setForm({...form,customer_id:v})} options={customers.map(c=>[c.id,c.name])}/><Select label="Product" value={form.product_id} onChange={v=>setForm({...form,product_id:v})} options={products.map(p=>[p.id,p.name])}/><Field label="Size" value={selectedProduct?.size||''} onChange={()=>{}}/><Field label="Quantity" type="number" value={form.quantity} onChange={v=>setForm({...form,quantity:v})} required/><Field label="Unit price override" type="number" value={form.unit_price} onChange={v=>setForm({...form,unit_price:v})}/><Field label="Amount paid" type="number" value={form.paid_amount} onChange={v=>setForm({...form,paid_amount:v})}/><Field label="Discount" type="number" value={form.discount} onChange={v=>setForm({...form,discount:v})}/><Field label="GST %" type="number" value={form.gst_percent} onChange={v=>setForm({...form,gst_percent:v})}/></div><button className="primary-button">Generate & print bill</button></form></PanelForm><section className="panel report-table"><div className="panel-head"><div><p className="eyebrow">SALES REPORT</p><h2>All bills</h2></div></div><DataTable columns={['Bill','Date','Customer','Size','Total','Paid','Balance','Status','Print']} rows={bills.map(b=>[b.bill_number,new Date(b.bill_date).toLocaleDateString('en-IN'),b.customer_name,b.size||'—',`₹${Number(b.total_amount).toLocaleString('en-IN')}`,`₹${Number(b.paid_amount).toLocaleString('en-IN')}`,`₹${Number(b.balance).toLocaleString('en-IN')}`,b.status,<button className="table-button" onClick={()=>printBill(b.id)}>Print</button>])}/></section></>
}

function PaymentsView({ customers, suppliers, refresh, notify }) {
  const [form,setForm]=useState({party_type:'customer',direction:'in',amount:'',method:'cash',customer_id:'',supplier_id:'',reference:''})
  async function submit(e){
    e.preventDefault()
    if (!form.amount || Number(form.amount) <= 0) { notify('Enter a valid payment amount'); return }
    if (form.party_type === 'customer' && !form.customer_id) { notify('Select a customer'); return }
    if (form.party_type === 'supplier' && !form.supplier_id) { notify('Select a supplier'); return }
    try{
      await api('/payments',{method:'POST',body:JSON.stringify({direction:form.direction,amount:Number(form.amount),method:form.method,reference:form.reference||null,customer_id:form.party_type==='customer'&&form.customer_id?Number(form.customer_id):null,supplier_id:form.party_type==='supplier'&&form.supplier_id?Number(form.supplier_id):null})})
      notify('Payment recorded')
      setForm({party_type:'customer',direction:'in',amount:'',method:'cash',customer_id:'',supplier_id:'',reference:''})
      refresh()
    }catch(e){notify(e.message)}
  }
  function selectParty(type){setForm({...form,party_type:type,customer_id:'',supplier_id:''})}
  return <PanelForm title="Record payment" description="Choose one party type and record the payment for that party."><form className="form wide-form" onSubmit={submit}><div className="party-selector"><button type="button" className={form.party_type==='customer'?'party-button active':'party-button'} onClick={()=>selectParty('customer')}>Customer received</button><button type="button" className={form.party_type==='supplier'?'party-button active':'party-button'} onClick={()=>selectParty('supplier')}>Supplier paid</button></div><div className="form-grid"><Select label="Direction" value={form.direction} onChange={v=>setForm({...form,direction:v})} options={form.party_type==='customer'?[['in','Credit / received']]:[['out','Debit / paid']]}/><Field label="Amount" type="number" value={form.amount} onChange={v=>setForm({...form,amount:v})} required/><Select label="Method" value={form.method} onChange={v=>setForm({...form,method:v})} options={[['cash','Cash'],['upi','UPI'],['bank','Bank'],['cheque','Cheque']]}/>{form.party_type==='customer'?<Select label="Customer" value={form.customer_id} onChange={v=>setForm({...form,customer_id:v})} options={customers.map(c=>[c.id,c.name])}/>:<Select label="Supplier" value={form.supplier_id} onChange={v=>setForm({...form,supplier_id:v})} options={suppliers.map(s=>[s.id,s.name])}/>}<Field label="Reference" value={form.reference} onChange={v=>setForm({...form,reference:v})}/></div><button className="primary-button">Record payment</button></form></PanelForm>
}

function ExpensesView({ refresh, notify }) {
  const [form,setForm]=useState({category:'',amount:'',description:''})
  async function submit(e){e.preventDefault();try{await api('/expenses',{method:'POST',body:JSON.stringify({...form,amount:Number(form.amount)})});notify('Expense recorded');setForm({category:'',amount:'',description:''});refresh()}catch(error){notify(error.message)}}
  return <PanelForm title="Record expense" description="Track rent, transport, salaries and other shop expenses."><form className="form wide-form" onSubmit={submit}><div className="form-grid"><Field label="Category" value={form.category} onChange={v=>setForm({...form,category:v})} required/><Field label="Amount" type="number" value={form.amount} onChange={v=>setForm({...form,amount:v})} required/><Field label="Description" value={form.description} onChange={v=>setForm({...form,description:v})}/></div><button className="primary-button">Record expense</button></form></PanelForm>
}

function ReportsView({ stock, accounts, profit, customerReport, supplierReport, bills, purchases }) {
  return <><div className="stats-grid"><StatCard label="Receivables" value={`₹${Number(accounts?.credit_receivable||0).toLocaleString('en-IN')}`} detail="Credit outstanding" tone="amber"/><StatCard label="Purchase payments" value={`₹${Number(accounts?.debit_purchase_payments||0).toLocaleString('en-IN')}`} detail="Debit payments" tone="blue"/><StatCard label="Cash collected" value={`₹${Number(accounts?.cash_collected||0).toLocaleString('en-IN')}`} detail="Collected sales" tone="green"/><StatCard label="Net profit" value={`₹${Number(profit?.net_profit||0).toLocaleString('en-IN')}`} detail="Net result" tone="red"/></div><div className="dashboard-grid"><section className="panel"><div className="panel-head"><div><p className="eyebrow">CUSTOMERS</p><h2>Customer balances</h2></div></div><DataTable columns={['Customer','Billed','Paid','Balance']} rows={customerReport.map(c=>[c.name,`₹${Number(c.total_billed).toLocaleString('en-IN')}`,`₹${Number(c.paid_amount).toLocaleString('en-IN')}`,`₹${Number(c.balance_due).toLocaleString('en-IN')}`])}/></section><section className="panel"><div className="panel-head"><div><p className="eyebrow">SUPPLIERS</p><h2>Purchaser balances</h2></div></div><DataTable columns={['Supplier','Purchased','Paid','Balance']} rows={supplierReport.map(s=>[s.name,`₹${Number(s.purchase_amount).toLocaleString('en-IN')}`,`₹${Number(s.paid_amount).toLocaleString('en-IN')}`,`₹${Number(s.balance_due).toLocaleString('en-IN')}`])}/></section></div></>
}

function Field({ label, type='text', value, onChange, required=false }) { return <label className="field"><span>{label}</span><input type={type} value={value} onChange={e=>onChange(e.target.value)} required={required}/></label> }
function Select({ label, value, onChange, options }) { return <label className="field"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}><option value="">Select {label.toLowerCase()}</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label> }

function printDocument(title, html, previewWindow) {
  const win = previewWindow || window.open('', '_blank', 'width=420,height=700')
  if (!win) {
    alert('Please allow popups to see the print preview.')
    return
  }

  win.document.open()
  win.document.write(`<!doctype html><html><head><title>${title}</title><style>@page{size:72mm auto;margin:3mm}body{width:66mm;margin:12px auto;font-family:'Courier New',monospace;font-size:11px;color:#000;background:#fff}.center{text-align:center}.line{border-top:1px dashed #000;margin:6px 0}.row{display:flex;justify-content:space-between;gap:8px}.small{font-size:10px}table{width:100%;border-collapse:collapse}th,td{font-size:10px;padding:3px 0;text-align:left}th:last-child,td:last-child{text-align:right}.preview-toolbar{position:sticky;top:0;width:66mm;margin:0 auto 10px;padding:8px 0;background:#fff;text-align:center}.preview-toolbar button{border:0;border-radius:6px;padding:8px 14px;margin:0 4px;font-weight:700;cursor:pointer}.print-button{background:#198754;color:#fff}.close-button{background:#e6edf3;color:#243b53}@media print{.preview-toolbar{display:none}body{margin:0}}</style></head><body><div class="preview-toolbar"><button class="print-button" onclick="window.print()">Print on Thermal Printer</button><button class="close-button" onclick="window.close()">Close</button></div>${html}</body></html>`)
  win.document.close()
  win.focus()
}

async function printBill(id) {
  const previewWindow = window.open('', '_blank', 'width=420,height=700')
  try {
    const bill = await api(`/sales/${id}`)
    const rows = bill.items.map(i => `<tr><td>${i.name}<br><span class="small">Size: ${i.size} | ${i.quantity} × ₹${Number(i.unit_price).toLocaleString('en-IN')}</span></td><td>₹${Number(i.line_total).toLocaleString('en-IN')}</td></tr>`).join('')
    printDocument('Sales Bill', `<div class="center"><h3>MAHAVIR CLOTH &amp; READYMADES SHOP</h3><div>Moshi</div><div class="small">SALES BILL</div></div><div class="line"></div><div>Bill: ${bill.bill_number}</div><div>Date: ${new Date(bill.bill_date).toLocaleString('en-IN')}</div><div>Customer: ${bill.customer.name}</div><div>Phone: ${bill.customer.phone || '-'}</div><div class="line"></div><table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="line"></div><div class="row"><span>Subtotal</span><b>₹${Number(bill.subtotal).toLocaleString('en-IN')}</b></div><div class="row"><span>Discount</span><b>₹${Number(bill.discount).toLocaleString('en-IN')}</b></div><div class="row"><span>GST</span><b>₹${Number(bill.tax).toLocaleString('en-IN')}</b></div><div class="row"><b>Total</b><b>₹${Number(bill.total_amount).toLocaleString('en-IN')}</b></div><div class="row"><span>Paid</span><b>₹${Number(bill.paid_amount).toLocaleString('en-IN')}</b></div><div class="row"><span>Balance</span><b>₹${Number(bill.balance).toLocaleString('en-IN')}</b></div><div class="line"></div><div class="center">Thank you! Visit again.</div>`, previewWindow)
  } catch (error) {
    alert(error.message)
  }
}

async function printPurchase(id) {
  const previewWindow = window.open('', '_blank', 'width=420,height=700')
  try {
    const order = await api(`/purchase-orders/${id}`)
    const rows = order.items.map(i => `<tr><td>${i.name}<br><span class="small">Size: ${i.size} | ${i.quantity} × ₹${Number(i.purchase_price).toLocaleString('en-IN')}</span></td><td>₹${Number(i.line_total).toLocaleString('en-IN')}</td></tr>`).join('')
    printDocument('Purchase Order', `<div class="center"><h3>MAHAVIR CLOTH &amp; READYMADES SHOP</h3><div>Moshi</div><div>PURCHASE ORDER</div></div><div class="line"></div><div>Order: ${order.order_number}</div><div>Date: ${new Date(order.order_date).toLocaleString('en-IN')}</div><div>Status: ${order.status}</div><div>Supplier: ${order.supplier.name}</div><div>Phone: ${order.supplier.phone || '-'}</div><div class="line"></div><table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="line"></div><div class="row"><b>Total Purchase</b><b>₹${Number(order.total_amount).toLocaleString('en-IN')}</b></div><div class="line"></div><div class="center">Authorized Signature</div>`, previewWindow)
  } catch (error) {
    alert(error.message)
  }
}

function LoginScreen({ onLogin }) {
  const [email,setEmail]=useState('admin@mahavir.local')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  async function submit(e){
    e.preventDefault(); setLoading(true); setError('')
    try{
      const response=await api('/auth/login',{method:'POST',body:JSON.stringify({email,password})})
      onLogin(response.user,response.access_token)
    }catch(e){setError(e.message)}finally{setLoading(false)}
  }
  return <div className="login-page"><form className="login-card" onSubmit={submit}><div className="login-brand">MC</div><p className="eyebrow">MAHAVIR CLOTH &amp; READYMADES SHOP</p><h1>Sign in</h1><p className="login-subtitle">Moshi · Billing and inventory</p>{error&&<div className="login-error">{error}</div>}<label className="field"><span>Email</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label className="field"><span>Password</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="login-button" disabled={loading}>{loading?'Signing in…':'Login'}</button><div className="login-hints"><b>Admin</b> admin@mahavir.local / admin123<br/><b>Billing staff</b> staff@mahavir.local / staff123</div></form></div>
}

export default App


// ===== STATE =====
let FB = null;
let currentUser = null;
let config = {
  name: 'Rifa Dia das Crianças',
  prize: '1 Cesta de Dia das Crianças',
  total: 100,
  price: 4,
  date: '2026-10-12',
  pix: '13 99720-7363',
  pixname: 'Soelaine',
  org: 'UADADEC | Departamento dos Adolescentes',
  desc: 'Concorra a uma linda cesta recheada de guloseimas e muitas delícias!'
};
let allSales = [];
let currentSelected = [];
let currentSaleForReceipt = null;

// Firestore listeners
let unsubNumbers = null;
let unsubSales = null;
let unsubConfig = null;

// ===== FIREBASE INIT =====
document.addEventListener('fb-ready', () => {
  FB = window._FB;
  FB.onAuthStateChanged(FB.auth, async user => {
    if (user) {
      currentUser = user;
      await loadUserData(user.uid);
      showApp();
    } else {
      currentUser = null;
      currentUserData = null;
      detachListeners();
      showAuth();
    }
  });
});
if (window._fbReady) document.dispatchEvent(new Event('fb-ready'));

// ===== AUTH UI =====
function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t,i)=>t.classList.toggle('active',(i===0&&tab==='login')||(i===1&&tab==='register')));
  document.getElementById('loginForm').style.display = tab==='login'?'':'none';
  document.getElementById('registerForm').style.display = tab==='register'?'':'none';
  document.getElementById('authErr').style.display = 'none';
}

function showAuthErr(msg) {
  const el = document.getElementById('authErr');
  el.textContent = msg; el.style.display = 'block';
}

async function doLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass  = document.getElementById('loginPass').value;
  if (!email||!pass) { showAuthErr('Preencha e-mail e senha'); return; }
  try {
    await FB.signInWithEmailAndPassword(FB.auth, email, pass);
  } catch(e) {
    const msgs = { 'auth/invalid-credential':'E-mail ou senha incorretos', 'auth/user-not-found':'Usuário não encontrado', 'auth/wrong-password':'Senha incorreta' };
    showAuthErr(msgs[e.code]||'Erro: '+e.message);
  }
}

// ===== CHAVE MESTRE (não compartilhe este código) =====
const MASTER_KEY = 'Yasm172002152@';

async function doRegister() {
  const name       = document.getElementById('regName').value.trim();
  const phone      = document.getElementById('regPhone').value.trim();
  const email      = document.getElementById('regEmail').value.trim();
  const pass       = document.getElementById('regPass').value;
  const masterCode = document.getElementById('regMasterCode').value;
  if (!name||!email||!pass) { showAuthErr('Preencha todos os campos obrigatórios'); return; }
  if (pass.length < 6) { showAuthErr('Senha deve ter no mínimo 6 caracteres'); return; }
  // Se o código mestre for digitado, força role de admin independente de qualquer coisa
  const isMaster = masterCode === MASTER_KEY;
  try {
    const cred = await FB.createUserWithEmailAndPassword(FB.auth, email, pass);
    const usersRef = FB.collection(FB.db,'users');
    const snap = await FB.getDocs(usersRef);
    const isFirst = snap.empty;
    const role = isMaster ? 'admin' : (isFirst ? 'admin' : 'seller');
    await FB.setDoc(FB.doc(FB.db,'users',cred.user.uid), {
      name, phone, email, role,
      createdAt: Date.now(), sales: 0
    });
    if (isMaster) {
      // Pequeno delay para o Firestore persistir antes do redirecionamento
      await new Promise(r=>setTimeout(r,600));
    }
  } catch(e) {
    showAuthErr(e.code==='auth/email-already-in-use'?'E-mail já cadastrado':'Erro: '+e.message);
  }
}

async function doLogout() {
  await releaseAllSelected();
  detachListeners();
  await FB.signOut(FB.auth);
}

// ===== USER DATA =====
async function loadUserData(uid) {
  const snap = await FB.getDoc(FB.doc(FB.db,'users',uid));
  currentUserData = snap.exists() ? snap.data() : { name: currentUser.email.split('@')[0], role:'seller' };
}

function isAdmin() { return currentUserData?.role === 'admin'; }

// ===== SHOW APP =====
function showApp() {
  // Se for admin, redireciona direto para o painel administrativo completo
  if (isAdmin()) {
    window.location.href = 'admin.html';
    return;
  }

  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('app').style.display = 'block';

  const name = currentUserData.name || '—';
  document.getElementById('sidebarName').textContent = name;
  document.getElementById('sidebarRole').textContent = '👤 Vendedor';
  document.getElementById('sidebarAvatar').textContent = name.charAt(0).toUpperCase();

  listenConfig();
  listenNumbers();
  listenSales();
  goPage('dashboard');
}

function showAuth() {
  document.getElementById('authScreen').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
}

function detachListeners() {
  if (unsubNumbers) { unsubNumbers(); unsubNumbers=null; }
  if (unsubSales)   { unsubSales();   unsubSales=null;   }
  if (unsubConfig)  { unsubConfig();  unsubConfig=null;  }
}

// ===== NAVIGATION =====
function goPage(id) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item,.mob-btn').forEach(b=>b.classList.remove('active'));
  const page = document.getElementById('page-'+id);
  if (page) page.classList.add('active');
  ['ni-','mn-'].forEach(pre=>{ const el=document.getElementById(pre+id); if(el)el.classList.add('active'); });

  if (id==='dashboard') renderDashboard();
  if (id==='numeros')   renderSelGrid();
  if (id==='vender')    fillSaleForm();
  if (id==='recibo')    searchReceipts();
  if (id==='admin')     renderAdmin();
  if (id==='template')  loadSavedTemplate();
  if (id==='config')    fillConfig();
}

// ===== CONFIG (FIRESTORE) =====
function listenConfig() {
  if (unsubConfig) unsubConfig();
  unsubConfig = FB.onSnapshot(FB.doc(FB.db,'config','main'), snap => {
    if (snap.exists()) config = snap.data();
    updateDashHeader();
  });
}

async function saveConfig() {
  const newTotal = parseInt(document.getElementById('cfgTotal').value)||100;
  const oldTotal = config.total||100;
  config = {
    name:  document.getElementById('cfgName').value.trim()||'Minha Rifa',
    prize: document.getElementById('cfgPrize').value.trim(),
    total: newTotal,
    price: parseFloat(document.getElementById('cfgPrice').value)||0,
    date:  document.getElementById('cfgDate').value,
    pix:   document.getElementById('cfgPix').value.trim(),
    org:   document.getElementById('cfgOrg').value.trim(),
    desc:  document.getElementById('cfgDesc').value.trim()
  };
  await FB.setDoc(FB.doc(FB.db,'config','main'), config);
  if (newTotal !== oldTotal) await initNumbers(newTotal);
  toast('Configurações salvas!','ok');
}

function fillConfig() {
  ['Name','Prize','Total','Price','Date','Pix','Org','Desc'].forEach(k=>{
    const el = document.getElementById('cfg'+k);
    const key = k.toLowerCase();
    if (el) el.value = config[key]||'';
  });
  document.getElementById('cfgTotal').value = config.total||100;
  document.getElementById('cfgPrice').value = config.price||0;
}

async function initNumbers(total) {
  toast('Criando números...','info');
  const batch = FB.writeBatch(FB.db);
  for (let i=1; i<=total; i++) {
    const k = String(i).padStart(2,'0');
    batch.set(FB.doc(FB.db,'numbers',k), { status:'available' });
  }
  await batch.commit();
  toast('Números reiniciados!','info');
}

async function confirmReset() {
  if (!confirm('⚠️ ATENÇÃO: Isso vai APAGAR todos os números e vendas. Continuar?')) return;
  // Delete all sales
  const salesSnap = await FB.getDocs(FB.collection(FB.db,'sales'));
  const batch = FB.writeBatch(FB.db);
  salesSnap.forEach(d => batch.delete(d.ref));
  await batch.commit();
  // Reinit numbers
  await initNumbers(config.total||100);
  toast('Sistema resetado!','info');
}

// ===== NUMBERS LISTENER (FIRESTORE) =====
function listenNumbers() {
  if (unsubNumbers) unsubNumbers();
  unsubNumbers = FB.onSnapshot(FB.collection(FB.db,'numbers'), snap => {
    snap.forEach(d => { numbers[d.id] = d.data(); });
    // Also remove numbers not in snap (if reset)
    const ids = new Set(snap.docs.map(d=>d.id));
    Object.keys(numbers).forEach(k=>{ if(!ids.has(k)) delete numbers[k]; });
    if (Object.keys(numbers).length === 0) initNumbers(config.total||100);
    renderDashboard();
    renderSelGrid();
    updateSidebar();
  });
}

function listenSales() {
  if (unsubSales) unsubSales();
  // Admin vê todas as vendas; vendedor só vê as próprias (evita erro de permissão)
  const salesRef = FB.collection(FB.db,'sales');
  const q = isAdmin()
    ? salesRef
    : FB.query(salesRef, FB.where('sellerUid','==', currentUser.uid));
  unsubSales = FB.onSnapshot(q, snap => {
    allSales = [];
    snap.forEach(d => { allSales.push({...d.data(), id:d.id}); });
    allSales.sort((a,b)=>b.date-a.date);
    searchReceipts();
    if (document.getElementById('page-admin')?.classList.contains('active')) renderAdmin();
    updateSidebar();
  }, err => {
    console.warn('Sales listener:', err.message);
    toast('Erro de permissão. Verifique as regras do Firestore.','err');
  });
}

// ===== STATS =====
function getStats() {
  const vals = Object.values(numbers);
  const total = vals.length;
  const sold = vals.filter(n=>n.status==='sold').length;
  const reserved = vals.filter(n=>n.status==='reserved').length;
  const avail = vals.filter(n=>n.status==='available').length;
  const revenue = sold * (config.price||0);
  return {total,sold,reserved,avail,revenue};
}

function updateSidebar() {
  const mine = allSales.filter(s=>s.sellerUid===currentUser?.uid);
  const count = mine.reduce((a,s)=>a+(s.nums||[]).length,0);
  document.getElementById('sidebarSales').textContent = count>0?`${count} cota(s) vendida(s)`:'';
}

// ===== DASHBOARD =====
function updateDashHeader() {
  document.getElementById('dashTitle').textContent = config.name || '🎟️ Rifa';
  document.getElementById('dashSub').textContent = config.prize ? `🏆 Prêmio: ${config.prize}` : 'Configure em ⚙️ Configurações';
}

function renderDashboard() {
  const st = getStats();
  updateDashHeader();
  document.getElementById('stTotal').textContent = st.total;
  document.getElementById('stSold').textContent = st.sold;
  document.getElementById('stAvail').textContent = st.avail;
  document.getElementById('stRev').textContent = 'R$'+st.revenue.toLocaleString('pt-BR',{minimumFractionDigits:2});
  const pct = st.total>0?Math.round((st.sold/st.total)*100):0;
  document.getElementById('progPct').textContent = pct+'%';
  document.getElementById('progFill').style.width = pct+'%';
  document.getElementById('progDetail').textContent = `${st.sold} / ${st.total} cotas vendidas`;
  renderNumGrid('dashGrid',false,'all');
}

function filterGrid(f,btn) {
  document.querySelectorAll('.nf-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderNumGrid('dashGrid',false,f);
}

function renderNumGrid(elId,selectable,filter) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML='';
  const sorted = Object.keys(numbers).sort((a,b)=>parseInt(a)-parseInt(b));
  sorted.forEach(num=>{
    const data = numbers[num];
    if (filter==='sold'&&data.status!=='sold') return;
    if (filter==='available'&&data.status!=='available') return;
    if (filter==='reserved'&&data.status!=='reserved') return;
    const div = document.createElement('div');
    div.className='nc';
    const isMine = currentSelected.includes(num);
    if (isMine) div.classList.add('selected');
    else div.classList.add(data.status||'available');
    div.textContent=num;
    div.title=num;
    if (selectable&&data.status==='available'&&!isMine) div.onclick=()=>selectNum(num,div);
    else if (isMine) div.onclick=()=>deselectNum(num);
    else if (!selectable&&data.status==='sold') div.onclick=()=>showNumInfo(num,data);
    el.appendChild(div);
  });
}

// ===== SELECT NUMBERS =====
function renderSelGrid() {
  const el=document.getElementById('selGrid');
  if(!el)return;
  el.innerHTML='';
  const sorted=Object.keys(numbers).sort((a,b)=>parseInt(a)-parseInt(b));
  sorted.forEach(num=>{
    const data=numbers[num];
    const div=document.createElement('div');
    div.className='nc';
    div.id='nc_'+num;
    const isMine=currentSelected.includes(num);
    if (isMine) div.classList.add('my-selected');
    else div.classList.add(data.status||'available');
    div.textContent=num;
    if (data.status==='available'&&!isMine) div.onclick=()=>selectNum(num,div);
    else if (isMine) div.onclick=()=>deselectNum(num);
    else { div.title=data.status==='sold'?'Vendido':'Reservado/Selecionado'; }
    el.appendChild(div);
  });
  updateSelectedDisplay();
}

async function selectNum(num) {
  // Double-check on Firestore to prevent race conditions
  try {
    const snap = await FB.getDoc(FB.doc(FB.db,'numbers',num));
    if (!snap.exists()||snap.data().status!=='available') {
      toast('Número já reservado!','err');
      return;
    }
    // Lock optimistically
    await FB.updateDoc(FB.doc(FB.db,'numbers',num),{
      status:'selecting',
      sellerUid: currentUser.uid,
      sellerName: currentUserData.name
    });
    currentSelected.push(num);
    updateSelectedDisplay();
  } catch(e) { toast('Erro: '+e.message,'err'); }
}

async function deselectNum(num) {
  try {
    await FB.updateDoc(FB.doc(FB.db,'numbers',num),{status:'available',sellerUid:null,sellerName:null});
    currentSelected=currentSelected.filter(n=>n!==num);
    updateSelectedDisplay();
  } catch(e){ toast('Erro: '+e.message,'err'); }
}

async function clearMySelection() {
  const batch=FB.writeBatch(FB.db);
  currentSelected.forEach(num=>{
    batch.update(FB.doc(FB.db,'numbers',num),{status:'available',sellerUid:null,sellerName:null});
  });
  await batch.commit();
  currentSelected=[];
  updateSelectedDisplay();
}

async function releaseAllSelected() {
  if (!currentSelected.length) return;
  try {
    const batch=FB.writeBatch(FB.db);
    currentSelected.forEach(num=>{
      batch.update(FB.doc(FB.db,'numbers',num),{status:'available',sellerUid:null,sellerName:null});
    });
    await batch.commit();
    currentSelected=[];
  } catch(e){}
}

function updateSelectedDisplay() {
  const disp=document.getElementById('selectedDisplay');
  const btn=document.getElementById('goSellBtn');
  const sorted=[...currentSelected].sort((a,b)=>parseInt(a)-parseInt(b));

  if (!disp) return;
  if (sorted.length===0) {
    disp.innerHTML='<span class="sel-hint">Clique nos números verdes acima para selecionar</span>';
    if (btn) btn.disabled=true;
  } else {
    disp.innerHTML=sorted.map(n=>`<span class="num-tag">${n}<span class="num-tag-remove" onclick="deselectNum('${n}')">×</span></span>`).join('');
    if (btn) btn.disabled=false;
  }

  // Sale form display (readonly)
  const sd=document.getElementById('saleNumsDisplay');
  const st=document.getElementById('saleTotal');
  if (sd) {
    if (sorted.length===0) {
      sd.innerHTML='<span class="sel-hint">Nenhum número selecionado. Vá em 🎰 Números primeiro.</span>';
    } else {
      sd.innerHTML=sorted.map(n=>`<span class="num-tag readonly">${n}</span>`).join('');
    }
  }
  if (st) {
    const total=sorted.length*(config.price||0);
    st.textContent=sorted.length>0?`${sorted.length} número(s) • Total: R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2})}`:'';
  }
}

// ===== NUM INFO MODAL =====
function showNumInfo(num,data) {
  const sale=allSales.find(s=>(s.nums||[]).includes(num));
  if (!sale) return;
  document.getElementById('numInfoTitle').textContent=`Número ${num}`;
  document.getElementById('numInfoContent').innerHTML=`
    <div style="line-height:2.4;font-size:14px">
      <div>👤 <strong>${sale.buyer}</strong></div>
      <div>📞 ${sale.phone}</div>
      ${sale.cpf?`<div>🪪 ${sale.cpf}</div>`:''}
      <div>💳 ${sale.payMethod}</div>
      <div>📅 ${new Date(sale.date).toLocaleString('pt-BR')}</div>
      <div>${sale.payStatus==='paid'?'✅ Pago':'⏳ Reservado'}</div>
      <div style="margin-top:8px"><span class="badge badge-gold">Vendedor: ${sale.sellerName||'—'}</span></div>
    </div>`;
  document.getElementById('numInfoModal').classList.add('open');
}

// ===== FILL SALE FORM =====
function fillSaleForm() {
  document.getElementById('saleSellerName').value=currentUserData?.name||'—';
  updateSelectedDisplay();
}

// ===== REGISTER SALE (FIRESTORE) =====
async function registerSale() {
  const buyer=document.getElementById('buyerName').value.trim();
  const phone=document.getElementById('buyerPhone').value.trim();
  const cpf=document.getElementById('buyerCPF').value.trim();
  const payMethod=document.getElementById('payMethod').value;
  const payStatus=document.getElementById('payStatus').value;
  const notes=document.getElementById('saleNotes').value.trim();

  if (!buyer||!phone){toast('Preencha nome e telefone!','err');return;}
  if (currentSelected.length===0){toast('Nenhum número selecionado!','err');return;}

  const nums=[...currentSelected].sort((a,b)=>parseInt(a)-parseInt(b));
  const saleData={
    buyer,phone,cpf,nums,payMethod,payStatus,notes,
    sellerUid:currentUser.uid, sellerName:currentUserData.name,
    date:Date.now()
  };

  try {
    // Write sale to Firestore
    const saleRef=await FB.addDoc(FB.collection(FB.db,'sales'),saleData);
    // Update number statuses
    const batch=FB.writeBatch(FB.db);
    nums.forEach(n=>{
      batch.update(FB.doc(FB.db,'numbers',n),{
        status:payStatus==='paid'?'sold':'reserved',
        buyerId:saleRef.id,
        sellerUid:currentUser.uid,
        sellerName:currentUserData.name
      });
    });
    await batch.commit();
    // Update seller sales count
    await FB.updateDoc(FB.doc(FB.db,'users',currentUser.uid),{
      sales:(currentUserData.sales||0)+nums.length
    });
    currentUserData.sales=(currentUserData.sales||0)+nums.length;

    currentSelected=[];
    updateSelectedDisplay();
    ['buyerName','buyerPhone','buyerCPF','saleNotes'].forEach(id=>document.getElementById(id).value='');
    currentSaleForReceipt={...saleData,id:saleRef.id};
    toast(`Venda registrada! ${nums.length} número(s)✅`,'ok');
    goPage('recibo');
  } catch(e){ toast('Erro: '+e.message,'err'); }
}

// ===== RECEIPTS =====
function searchReceipts() {
  const q=(document.getElementById('recSearch')?.value||'').toLowerCase().trim();
  let results=allSales;
  if (!isAdmin()) results=results.filter(s=>s.sellerUid===currentUser?.uid);
  if (q) results=results.filter(s=>
    (s.buyer||'').toLowerCase().includes(q)||
    (s.phone||'').includes(q)||
    (s.nums||[]).some(n=>n.includes(q))
  );
  const el=document.getElementById('recResults');
  if (!el) return;
  el.innerHTML=results.slice(0,30).map(s=>`
    <div class="sale-row ${currentSaleForReceipt?.id===s.id?'active':''}" onclick="selectSaleForReceipt('${s.id}')">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div style="font-weight:700;font-size:14px">${s.buyer}</div>
        <span class="badge badge-${s.payStatus==='paid'?'green':'gold'}">${s.payStatus==='paid'?'Pago':'Reservado'}</span>
      </div>
      <div style="color:var(--text2);font-size:12px;margin-top:3px">${s.phone} • ${(s.nums||[]).length} nº • ${new Date(s.date).toLocaleDateString('pt-BR')} • ${s.sellerName||'—'}</div>
    </div>
  `).join('')||'<div class="empty-state"><span class="es-icon">🧾</span><p>Nenhuma venda encontrada</p></div>';

  if (currentSaleForReceipt) {
    const found=allSales.find(s=>s.id===currentSaleForReceipt.id);
    if (found){ currentSaleForReceipt=found; renderReceipt(); }
  }
}

function selectSaleForReceipt(id) {
  currentSaleForReceipt=allSales.find(s=>s.id===id);
  document.getElementById('recEditCard').style.display='block';
  renderReceipt();
  searchReceipts(); // refresh active state
}

function renderReceipt() {
  const s=currentSaleForReceipt;
  if (!s) return;
  const title=document.getElementById('recTitle').value||'RECIBO DE PARTICIPAÇÃO';
  const footer=document.getElementById('recFooter').value||'';
  const total=(s.nums||[]).length*(config.price||0);
  document.getElementById('recDocWrap').innerHTML=`
    <div class="receipt-doc" id="recDoc">
      <h2>🎟️ ${title}</h2>
      <div class="receipt-sub">${config.name||''}</div>
      <hr class="rec-hr">
      <div class="rec-row"><span class="rl">Comprador</span><span class="rv">${s.buyer}</span></div>
      <div class="rec-row"><span class="rl">Telefone</span><span class="rv">${s.phone}</span></div>
      ${s.cpf?`<div class="rec-row"><span class="rl">CPF</span><span class="rv">${s.cpf}</span></div>`:''}
      <div class="rec-row"><span class="rl">Vendedor</span><span class="rv">${s.sellerName||'—'}</span></div>
      <div class="rec-row"><span class="rl">Pagamento</span><span class="rv">${s.payMethod}</span></div>
      <div class="rec-row"><span class="rl">Status</span><span class="rv" style="color:${s.payStatus==='paid'?'#059669':'#d97706'}">${s.payStatus==='paid'?'✅ Pago':'⏳ Reservado'}</span></div>
      <div class="rec-row"><span class="rl">Data</span><span class="rv">${new Date(s.date).toLocaleString('pt-BR')}</span></div>
      <hr class="rec-hr">
      <div class="rec-row"><span class="rl">Cotas adquiridas</span><span class="rv">${(s.nums||[]).length}</span></div>
      <div class="rec-nums"><strong>Números:</strong> ${(s.nums||[]).sort((a,b)=>parseInt(a)-parseInt(b)).join(' · ')}</div>
      ${config.prize?`<div class="rec-row" style="margin-top:6px"><span class="rl">Prêmio</span><span class="rv">${config.prize}</span></div>`:''}
      ${config.pix?`<div class="rec-row"><span class="rl">Pix</span><span class="rv">${config.pix}${config.pixname ? ` (${config.pixname})` : ''}</span></div>`:''}
      ${config.date?`<div class="rec-row"><span class="rl">Sorteio</span><span class="rv">${new Date(config.date+'T12:00').toLocaleDateString('pt-BR')}</span></div>`:''}
      <hr class="rec-hr">
      <div class="rec-total">Total: R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2})}</div>
      <div class="rec-foot">${footer}</div>
    </div>`;
  document.getElementById('recPreviewArea').style.display='block';
  document.getElementById('recEmpty').style.display='none';
}

async function downloadReceiptPDF() {
  const el=document.getElementById('recDoc');
  if(!el){toast('Nenhum recibo selecionado','err');return;}
  toast('Gerando PDF...','info');
  const canvas=await html2canvas(el,{scale:2,backgroundColor:'#fff'});
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a5'});
  const w=pdf.internal.pageSize.getWidth();
  const h=(canvas.height*w)/canvas.width;
  pdf.addImage(canvas.toDataURL('image/png'),'PNG',0,0,w,h);
  pdf.save(`recibo_${(currentSaleForReceipt?.buyer||'').replace(/\s/g,'_')}.pdf`);
  toast('PDF baixado!','ok');
}

function copyReceiptTxt() {
  const s=currentSaleForReceipt;
  if(!s)return;
  const total=(s.nums||[]).length*(config.price||0);
  const txt=`🎟️ RECIBO — ${config.name||''}\n\n👤 ${s.buyer}\n📞 ${s.phone}\n💳 ${s.payMethod}\n${s.payStatus==='paid'?'✅ Pago':'⏳ Reservado'}\n\n🔢 ${(s.nums||[]).length} cota(s)\nNúmeros: ${(s.nums||[]).sort((a,b)=>parseInt(a)-parseInt(b)).join(', ')}\n\n${config.prize?`🏆 Prêmio: ${config.prize}\n`:''}${config.pix?`💠 Pix: ${config.pix}${config.pixname ? ` (${config.pixname})` : ''}\n`:''}${config.date?`📅 Sorteio: ${new Date(config.date+'T12:00').toLocaleDateString('pt-BR')}\n`:''}\n💰 Total: R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2})}\n\n${document.getElementById('recFooter').value||''}`;
  navigator.clipboard.writeText(txt).then(()=>toast('Copiado!','ok'));
}

function whatsappReceipt() {
  const s=currentSaleForReceipt;
  if(!s)return;
  const total=(s.nums||[]).length*(config.price||0);
  const txt=encodeURIComponent(`🎟️ *${config.name||'Rifa'}*\n\n👤 *${s.buyer}*\n📞 ${s.phone}\n\n🔢 ${(s.nums||[]).length} cota(s): ${(s.nums||[]).sort((a,b)=>parseInt(a)-parseInt(b)).join(', ')}\n${config.prize?`🏆 ${config.prize}\n`:''}${config.pix?`💠 Pix: ${config.pix}${config.pixname ? ` (${config.pixname})` : ''}\n`:''}\n💰 R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2})}\n\n${document.getElementById('recFooter').value||''}`);
  window.open(`https://api.whatsapp.com/send?text=${txt}`,'_blank');
}

// ===== TEMPLATE / STORY =====
function getTemplateParams() {
  const st=getStats();
  const avNums=Object.entries(numbers).filter(([,v])=>v.status==='available').map(([k])=>k).sort((a,b)=>parseInt(a)-parseInt(b));
  const soNums=Object.entries(numbers).filter(([,v])=>v.status==='sold').map(([k])=>k).sort((a,b)=>parseInt(a)-parseInt(b));
  const allNums=Object.keys(numbers).sort((a,b)=>parseInt(a)-parseInt(b));
  const mkGrid=(arr,fg,bg,bd)=>arr.map(n=>`<span style="display:inline-block;margin:1px;padding:2px 5px;background:${bg};color:${fg};border:1px solid ${bd};border-radius:3px;font-size:9px;font-weight:800;font-family:monospace">${n}</span>`).join('');
  // Grade completa: branco=disponivel, vermelho=vendido (para {{GRADE_NUMEROS}})
  const mkFullGrid=()=>allNums.map(n=>{
    const d=numbers[n];
    const sold=d.status==='sold'||d.status==='reserved';
    return `<div style="aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:900;border-radius:2px;border:1px solid ${sold?'#922b21':'#aaa'};background:${sold?'#c0392b':'#fff'};color:${sold?'#fff':'#111';font-family:monospace">${n}</div>`;
  }).join('');
  return {
    '{{NOME_RIFA}}':  config.name||'Minha Rifa',
    '{{PREMIO}}':     config.prize||'—',
    '{{SORTEIO}}':    config.date?new Date(config.date+'T12:00').toLocaleDateString('pt-BR'):'—',
    '{{VALOR}}':      (config.price||0).toLocaleString('pt-BR',{minimumFractionDigits:2}),
    '{{TOTAL}}':      String(st.total),
    '{{VENDIDOS}}':   String(st.sold),
    '{{DISPONÍVEIS}}':String(st.avail),
    '{{DISPONIVEL}}': String(st.avail),
    '{{PROGRESSO}}':  st.total>0?Math.round((st.sold/st.total)*100)+'%':'0%',
    '{{PIX}}':        config.pix||'—',
    '{{NUMEROS_DISPONIVEIS}}': mkGrid(avNums,'#22c55e','#0f2a1a','#22c55e'),
    '{{NUMEROS_VENDIDOS}}':    mkGrid(soNums,'#fc8181','#2a0f0f','#e53e3e'),
    '{{GRADE_NUMEROS}}':       mkFullGrid(),
  };
}

function applyParams(html) {
  const params=getTemplateParams();
  Object.entries(params).forEach(([k,v])=>{ html=html.split(k).join(v); });
  return html;
}

function renderStory() {
  const raw=document.getElementById('htmlEditor').value.trim();
  if (!raw){ toast('Cole um HTML primeiro','err'); return; }
  const html=applyParams(raw);
  const inner=document.getElementById('storyInner');
  // Use a wrapper exactly 390x844, clip overflow
  inner.style.cssText='width:390px;height:844px;overflow:hidden;border-radius:20px;position:relative';
  inner.innerHTML=`<div style="width:390px;height:844px;overflow:hidden;position:absolute;top:0;left:0">${html}</div>`;
}

async function downloadStoryPNG() {
  renderStory();
  const inner=document.getElementById('storyInner');
  toast('Gerando PNG 390×844...','info');
  await new Promise(r=>setTimeout(r,250));
  try {
    const canvas=await html2canvas(inner,{
      scale:2, useCORS:true, allowTaint:true,
      width:390, height:844,
      windowWidth:390, windowHeight:844,
      backgroundColor:null
    });
    const a=document.createElement('a');
    a.download=`rifa_story_${(config.name||'rifa').replace(/\s/g,'_')}.png`;
    a.href=canvas.toDataURL('image/png');
    a.click();
    toast('PNG baixado!','ok');
  } catch(e){ toast('Erro ao gerar PNG: '+e.message,'err'); }
}

async function saveTemplate() {
  const html=document.getElementById('htmlEditor').value;
  await FB.setDoc(FB.doc(FB.db,'config','template'),{html, updatedAt:Date.now()});
  toast('Arte salva!','ok');
}

async function loadSavedTemplate() {
  try {
    const snap=await FB.getDoc(FB.doc(FB.db,'config','template'));
    if (snap.exists()&&snap.data().html) {
      document.getElementById('htmlEditor').value=snap.data().html;
      renderStory();
    }
  } catch(e){}
}

function loadDefaultArt() {
  document.getElementById('htmlEditor').value=`<div style="width:390px;height:844px;background:linear-gradient(160deg,#180800 0%,#3d1200 35%,#1a0600 70%,#0a0000 100%);position:relative;overflow:hidden;font-family:'Arial Black',Arial,sans-serif;display:flex;flex-direction:column">

  <!-- Textura de fundo -->
  <div style="position:absolute;inset:0;background-image:radial-gradient(circle at 20% 80%,rgba(212,160,23,.12) 0%,transparent 50%),radial-gradient(circle at 80% 20%,rgba(200,80,0,.1) 0%,transparent 50%);pointer-events:none;z-index:1"></div>

  <!-- Borda dupla dourada -->
  <div style="position:absolute;inset:10px;border:2.5px solid rgba(212,160,23,.8);border-radius:18px;pointer-events:none;z-index:10"></div>
  <div style="position:absolute;inset:15px;border:1px solid rgba(212,160,23,.3);border-radius:14px;pointer-events:none;z-index:10"></div>

  <!-- HEADER -->
  <div style="padding:28px 26px 14px;text-align:center;position:relative;z-index:2">
    <div style="font-size:11px;font-weight:900;letter-spacing:4px;color:rgba(212,160,23,.7);margin-bottom:6px;text-transform:uppercase">✦ CONCORRA AGORA ✦</div>
    <div style="color:#fff;font-size:30px;font-weight:900;line-height:1.1;text-transform:uppercase;letter-spacing:-0.5px;text-shadow:0 2px 20px rgba(0,0,0,.9)">{{NOME_RIFA}}</div>
    <div style="margin-top:12px;display:inline-flex;align-items:center;gap:8px;background:linear-gradient(135deg,rgba(212,160,23,.2),rgba(212,160,23,.05));border:1px solid rgba(212,160,23,.4);border-radius:10px;padding:8px 18px">
      <span style="font-size:16px">🏆</span>
      <div>
        <div style="color:rgba(255,255,255,.5);font-size:9px;font-weight:800;letter-spacing:1.5px">PRÊMIO PRINCIPAL</div>
        <div style="color:#f0c040;font-size:16px;font-weight:900;margin-top:1px">{{PREMIO}}</div>
      </div>
    </div>
  </div>

  <!-- IMAGEM CENTRAL (placeholder emoji) -->
  <div style="text-align:center;position:relative;z-index:2;padding:6px 0 10px">
    <div style="font-size:100px;filter:drop-shadow(0 8px 30px rgba(0,0,0,.8)) drop-shadow(0 0 20px rgba(212,160,23,.3))">🍔</div>
  </div>

  <!-- STATS -->
  <div style="padding:0 22px;position:relative;z-index:2">
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <div style="flex:1;background:rgba(0,0,0,.5);border:1px solid rgba(34,197,94,.35);border-radius:12px;padding:10px;text-align:center">
        <div style="color:#22c55e;font-size:26px;font-weight:900;line-height:1">{{DISPONÍVEIS}}</div>
        <div style="color:rgba(255,255,255,.5);font-size:9px;font-weight:800;letter-spacing:1px;margin-top:2px">DISPONÍVEIS</div>
      </div>
      <div style="flex:1;background:rgba(0,0,0,.5);border:1px solid rgba(212,160,23,.35);border-radius:12px;padding:10px;text-align:center">
        <div style="color:#f0c040;font-size:26px;font-weight:900;line-height:1">{{PROGRESSO}}</div>
        <div style="color:rgba(255,255,255,.5);font-size:9px;font-weight:800;letter-spacing:1px;margin-top:2px">VENDIDO</div>
      </div>
      <div style="flex:1;background:rgba(0,0,0,.5);border:1px solid rgba(229,62,62,.35);border-radius:12px;padding:10px;text-align:center">
        <div style="color:#fc8181;font-size:26px;font-weight:900;line-height:1">{{VENDIDOS}}</div>
        <div style="color:rgba(255,255,255,.5);font-size:9px;font-weight:800;letter-spacing:1px;margin-top:2px">VENDIDOS</div>
      </div>
    </div>

    <!-- Barra de progresso -->
    <div style="background:rgba(0,0,0,.5);border-radius:20px;height:6px;margin-bottom:12px;overflow:hidden">
      <div style="height:100%;width:{{PROGRESSO}};background:linear-gradient(90deg,#d4a017,#f0c040);border-radius:20px"></div>
    </div>

    <!-- Números disponíveis -->
    <div style="background:rgba(0,0,0,.55);border:1px solid rgba(34,197,94,.2);border-radius:12px;padding:11px 12px;margin-bottom:10px;max-height:160px;overflow:hidden">
      <div style="color:rgba(34,197,94,.8);font-size:9px;font-weight:900;letter-spacing:2px;margin-bottom:7px;text-transform:uppercase">✅ Números disponíveis</div>
      <div style="line-height:1.8">{{NUMEROS_DISPONIVEIS}}</div>
    </div>
  </div>

  <!-- FOOTER -->
  <div style="padding:10px 22px 22px;position:relative;z-index:2;margin-top:auto">
    <!-- Valor -->
    <div style="background:linear-gradient(135deg,#d4a017,#f0c040);border-radius:12px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <div>
        <div style="color:rgba(0,0,0,.6);font-size:9px;font-weight:900;letter-spacing:1.5px;text-transform:uppercase">VALOR POR NÚMERO</div>
        <div style="color:#000;font-size:26px;font-weight:900;letter-spacing:-1px">R$ {{VALOR}}</div>
      </div>
      <div style="font-size:36px">🎟️</div>
    </div>
    <!-- Pix e sorteio -->
    <div style="display:flex;gap:8px">
      <div style="flex:1;background:rgba(0,0,0,.5);border:1px solid rgba(212,160,23,.25);border-radius:10px;padding:9px 12px">
        <div style="color:rgba(255,255,255,.4);font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1px">Chave Pix</div>
        <div style="color:#fff;font-size:12px;font-weight:800;margin-top:2px">{{PIX}}</div>
      </div>
      <div style="background:rgba(0,0,0,.5);border:1px solid rgba(212,160,23,.25);border-radius:10px;padding:9px 12px;text-align:center">
        <div style="color:rgba(255,255,255,.4);font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1px">Sorteio</div>
        <div style="color:#f0c040;font-size:12px;font-weight:900;margin-top:2px">{{SORTEIO}}</div>
      </div>
    </div>
  </div>
</div>`;
  renderStory();
  toast('Arte padrão carregada!','ok');
}

// ===== EXPORT MAPA PNG =====
async function exportMapaPNG() {
  renderDashboard();
  toast('Gerando PNG...','info');
  await new Promise(r=>setTimeout(r,100));
  const el=document.getElementById('dashGrid');
  const canvas=await html2canvas(el,{scale:2,backgroundColor:'#080810'});
  const a=document.createElement('a');
  a.download='mapa_numeros.png';
  a.href=canvas.toDataURL('image/png');
  a.click();
  toast('Mapa PNG baixado!','ok');
}

// ===== ADMIN (FIRESTORE) =====
async function renderAdmin() {
  if (!isAdmin()) return;

  const today=new Date(); today.setHours(0,0,0,0);
  const todaySales=allSales.filter(s=>s.date>=today.getTime());
  const totalNums=allSales.reduce((a,s)=>a+(s.nums||[]).length,0);
  const revenue=allSales.filter(s=>s.payStatus==='paid').reduce((a,s)=>a+(s.nums||[]).length*(config.price||0),0);

  // Users
  const usersSnap=await FB.getDocs(FB.collection(FB.db,'users'));
  const users={};
  usersSnap.forEach(d=>{ users[d.id]=d.data(); });
  const sellers=Object.entries(users);

  document.getElementById('adSellers').textContent=sellers.length;
  document.getElementById('adToday').textContent=todaySales.reduce((a,s)=>a+(s.nums||[]).length,0);
  document.getElementById('adTotal').textContent=totalNums;
  document.getElementById('adRevenue').textContent='R$'+revenue.toLocaleString('pt-BR',{minimumFractionDigits:2});

  // Ranking
  const byUid={};
  allSales.forEach(s=>{
    if(!byUid[s.sellerUid]) byUid[s.sellerUid]={name:s.sellerName||'—',count:0,paid:0,res:0};
    byUid[s.sellerUid].count+=(s.nums||[]).length;
    if(s.payStatus==='paid') byUid[s.sellerUid].paid+=(s.nums||[]).length*(config.price||0);
    else byUid[s.sellerUid].res+=(s.nums||[]).length;
  });
  const ranked=Object.values(byUid).sort((a,b)=>b.count-a.count);
  document.getElementById('rankingEl').innerHTML=ranked.length===0?
    '<div class="empty-state"><span class="es-icon">📊</span><p>Nenhuma venda ainda</p></div>':
    ranked.map((s,i)=>`
      <div class="rank-row">
        <div class="rank-pos ${i===0?'r1':i===1?'r2':i===2?'r3':''}">${i===0?'🥇':i===1?'🥈':i===2?'🥉':i+1}</div>
        <div>
          <div style="font-size:14px;font-weight:700">${s.name}</div>
          <div style="font-size:12px;color:var(--text2)">${s.count} cota(s) • ${s.paid>0?`R$${s.paid.toLocaleString('pt-BR',{minimumFractionDigits:2})} pagos`:'pendente'}</div>
        </div>
        <div style="text-align:right">
          <div class="badge badge-${s.paid>0?'green':'gold'}">${s.count} cotas</div>
        </div>
      </div>`).join('');

  // Seller filter
  const byUidAll={};
  allSales.forEach(s=>{if(!byUidAll[s.sellerUid])byUidAll[s.sellerUid]=s.sellerName||'—';});
  document.getElementById('adminSellerFilter').innerHTML=`<option value="">— Todos —</option>`+
    Object.entries(byUidAll).map(([uid,name])=>`<option value="${uid}">${name}</option>`).join('');

  // Sellers management
  document.getElementById('adminSellersEl').innerHTML=sellers.map(([uid,u])=>`
    <div class="seller-card">
      <div class="sc-info">
        <div class="name">${u.name} <span class="badge badge-${u.role==='admin'?'gold':'green'}">${u.role==='admin'?'👑 Admin':'👤 Vendedor'}</span></div>
        <div class="meta">${u.email||''} ${u.phone?'• '+u.phone:''} • ${u.sales||0} cota(s)</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${u.role!=='admin'?`<button class="btn btn-gold btn-sm" onclick="promoteUser('${uid}')">Promover</button>`:''}
        ${uid!==currentUser?.uid?`<button class="btn btn-red btn-sm" onclick="removeUser('${uid}')">Remover</button>`:''}
      </div>
    </div>`).join('');

  renderAdminSales();
}

function renderAdminSales() {
  const sellerFilter=document.getElementById('adminSellerFilter')?.value||'';
  const statusFilter=document.getElementById('adminStatusFilter')?.value||'';
  const search=(document.getElementById('adminSearch')?.value||'').toLowerCase();
  let filtered=allSales;
  if (sellerFilter) filtered=filtered.filter(s=>s.sellerUid===sellerFilter);
  if (statusFilter) filtered=filtered.filter(s=>s.payStatus===statusFilter);
  if (search) filtered=filtered.filter(s=>(s.buyer||'').toLowerCase().includes(search)||(s.phone||'').includes(search)||(s.nums||[]).some(n=>n.includes(search)));
  document.getElementById('adminSalesEl').innerHTML=filtered.slice(0,60).map(s=>`
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:11px 14px;margin-bottom:7px;font-size:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:8px;flex-wrap:wrap">
        <div style="font-weight:700;font-size:14px">${s.buyer}</div>
        <span class="badge badge-${s.payStatus==='paid'?'green':'gold'}">${s.payStatus==='paid'?'✅ Pago':'⏳ Reservado'}</span>
      </div>
      <div style="color:var(--text2);margin-bottom:4px">${s.phone}${s.cpf?' • '+s.cpf:''} • ${s.payMethod}</div>
      <div style="color:var(--text3);margin-bottom:6px">👤 ${s.sellerName||'—'} • ${new Date(s.date).toLocaleString('pt-BR')}</div>
      <div>${(s.nums||[]).sort((a,b)=>parseInt(a)-parseInt(b)).map(n=>`<span style="display:inline-block;background:var(--bg4);color:var(--gold2);border-radius:4px;padding:2px 6px;font-size:10px;font-weight:800;font-family:monospace;margin:1px">${n}</span>`).join('')}</div>
      ${s.notes?`<div style="color:var(--text2);margin-top:5px;font-style:italic">📝 ${s.notes}</div>`:''}
    </div>`).join('')||'<div class="empty-state"><span class="es-icon">📋</span><p>Nenhuma venda</p></div>';
}

async function promoteUser(uid) {
  if(!confirm('Tornar este usuário administrador?'))return;
  await FB.updateDoc(FB.doc(FB.db,'users',uid),{role:'admin'});
  toast('Usuário promovido a admin!','ok');
  renderAdmin();
}

async function removeUser(uid) {
  if(!confirm('Remover este usuário?'))return;
  await FB.deleteDoc(FB.doc(FB.db,'users',uid));
  toast('Usuário removido','info');
  renderAdmin();
}

// ===== UTILS =====
function toast(msg,type='') {
  const el=document.getElementById('toast');
  el.textContent=msg;
  el.className='toast show'+(type?' '+type:'');
  clearTimeout(window._toastTimer);
  window._toastTimer=setTimeout(()=>{el.className='toast';},3200);
}

function closeModal(id){ document.getElementById(id).classList.remove('open'); }

document.querySelectorAll('.modal-bg').forEach(el=>el.addEventListener('click',function(e){
  if(e.target===this)this.classList.remove('open');
}));

// Release numbers on tab close
window.addEventListener('beforeunload',()=>{
  currentSelected.forEach(num=>{
    try { FB?.updateDoc(FB?.doc(FB?.db,'numbers',num),{status:'available',sellerUid:null,sellerName:null}); }catch(e){}
  });
});

const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const rp=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(n);
async function load(){
 const r=await fetch("/api/admin/listings");
 if(r.status===401)throw Error("Sesi admin berakhir.");
 const rows=await r.json();
 $("adminListings").innerHTML=rows.length?rows.map(x=>`<article class="listing"><div class="listing-body"><span class="tag">${esc(x.rank)}</span><h3>${esc(x.nickname)}</h3><p>${rp(x.price)}</p><p>${esc(x.seller_name)} · ${esc(x.seller_whatsapp)}</p><button class="btn ghost" onclick="removeListing(${x.id})">Hapus iklan</button></div></article>`).join(""):'<div class="empty">Belum ada iklan.</div>';
 const o=await fetch("/api/admin/orders");const orders=await o.json();
 $("orders").innerHTML=orders.length?`<table style="width:100%;border-collapse:collapse;text-align:left"><tr><th>Invoice</th><th>Status</th><th>Nominal</th><th>Tanggal</th></tr>${orders.map(x=>`<tr><td>${esc(x.invoice)}</td><td>${esc(x.status)}</td><td>${rp(x.amount)}</td><td>${esc(x.created_at)}</td></tr>`).join("")}</table>`:"Belum ada pembayaran.";
}
window.removeListing=async id=>{if(!confirm("Hapus iklan ini?"))return;await fetch("/api/admin/listings/"+id,{method:"DELETE"});load();};
$("login").addEventListener("submit",async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));const r=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(d)});const j=await r.json();if(!r.ok){$("msg").textContent=j.error;return;}$("login").hidden=true;$("dashboard").hidden=false;load().catch(err=>$("msg").textContent=err.message);});
$("logout").onclick=async()=>{await fetch("/api/admin/logout",{method:"POST"});location.reload();};
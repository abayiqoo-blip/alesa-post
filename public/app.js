const rupiah = n => new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(n);
const el = id => document.getElementById(id);
el("year").textContent = new Date().getFullYear();

async function loadConfig(){
  try { const r=await fetch("/api/config"); const c=await r.json(); el("fee").textContent=rupiah(c.postFee); }
  catch(e){ el("fee").textContent="Biaya posting"; }
}
async function loadListings(){
  const box=el("listings");
  try{
    const r=await fetch("/api/listings"); const rows=await r.json();
    el("count").textContent=`${rows.length} iklan tersedia`;
    if(!rows.length){box.innerHTML='<div class="empty">Belum ada akun yang diposting. Jadilah penjual pertama!</div>';return;}
    box.innerHTML=rows.map(x=>{
      const img=x.image_url?`<img src="${esc(x.image_url)}" alt="Foto akun" loading="lazy" onerror="this.outerHTML='<div class=&quot;placeholder&quot;>ALESA POST</div>'">`:'<div class="placeholder">ALESA POST</div>';
      const wa=`https://wa.me/${x.seller_whatsapp}?text=${encodeURIComponent("Halo, saya tertarik dengan akun Mobile Legends "+x.nickname+" yang diposting di ALESA POST.")}`;
      return `<article class="listing">${img}<div class="listing-body"><span class="tag">${esc(x.rank)}</span><h3>${esc(x.nickname)}</h3><p class="desc">${esc(x.description)}</p><div class="price">${rupiah(x.price)}</div><a class="wa" href="${wa}" target="_blank" rel="noopener">Chat Penjual via WhatsApp</a></div></article>`;
    }).join("");
  }catch(e){box.innerHTML='<div class="empty">Gagal memuat akun. Pastikan server berjalan.</div>';}
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

el("postForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const btn=el("payBtn"), msg=el("message");
  btn.disabled=true;btn.textContent="Membuat pembayaran...";msg.textContent="";
  const data=Object.fromEntries(new FormData(e.target).entries());
  data.price=Number(data.price);
  try{
    const r=await fetch("/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await r.json();
    if(!r.ok) throw new Error(result.error||"Gagal membuat pesanan.");
    msg.textContent=`Pesanan ${result.invoice} berhasil dibuat. Mengalihkan ke DOKU...`;
    location.href=result.paymentUrl;
  }catch(err){msg.textContent=err.message;btn.disabled=false;btn.textContent="Bayar & Posting Akun";}
});
loadConfig();loadListings();
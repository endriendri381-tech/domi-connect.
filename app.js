// DOMI CONNECT 3.0 - 500 MB, explicit download links.
// Vendos këtu URL-në dhe anon/public key të projektit Supabase.
// Mos vendos kurrë service_role key në këtë skedar.
const SUPABASE_URL = "https://lfwfuhjncntqojpszkne.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_2PHnO9BqHQHLPqfTwbcn3A_F7df2iF9";
const MAX_FILE_BYTES = 500 * 1024 * 1024;
const LEGACY_FILE_BYTES = 25 * 1024 * 1024;
const CHUNK_BYTES = 5 * 1024 * 1024;
const BUCKET = "domi-files";

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_ANON_KEY.includes("PASTE_") &&
  !SUPABASE_URL.includes("PASTE_");

let client = null;
let realtimeChannel = null;
let transferBusy = false;
let activeDownloadUrl = null;
const isChunked = path => /\/dc-v2-[0-9a-f-]+\/manifest\.json$/i.test(path || "");
const partPath = (prefix, i) => `${prefix}/part-${String(i).padStart(4,"0")}.bin`;
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));

function transferProgress(label, done, total, started) {
  const pct = total ? Math.min(100, Math.floor(100*done/total)) : (done === 0 ? 100 : 0);
  $("transferPanel").classList.remove("hidden");
  $("transferBar").value = pct;
  const elapsed = Math.max((performance.now()-started)/1000, 0.1);
  const speed = (done/1024/1024/elapsed).toFixed(2);
  $("transferText").textContent = `${label} · ${pct}% · ${(done/1024/1024).toFixed(1)} / ${(total/1024/1024).toFixed(1)} MB · ${speed} MB/s`;
}
function clearDownload() {
  if (activeDownloadUrl) URL.revokeObjectURL(activeDownloadUrl);
  activeDownloadUrl = null;
  $("transferResult").replaceChildren();
}
function setTransferBusy(value) {
  transferBusy = value;
  for (const id of ["uploadBtn","fileInput","signOutBtn"]) $(id).disabled = value;
  if (value) {
    clearDownload();
  }
}
function transferNotice(message) { $("transferNote").textContent = message; }
function transient(error) {
  const code = Number(error?.statusCode || error?.status || 0);
  return [408,425,429,500,502,503,504].includes(code) ||
    (!code && /fetch|network|timeout|connection|load failed/i.test(error?.message || ""));
}
async function retry(operation, label) {
  for (let attempt=0; ; attempt++) {
    try {
      const {data,error} = await operation();
      if (error) throw error;
      return data;
    } catch (error) {
      if (attempt >= 3 || !transient(error)) throw error;
      transferNotice(`${label}: riprovim ${attempt+1}/3...`);
      await sleep(1000 * 2**attempt);
    }
  }
}
async function putObject(path, blob, contentType) {
  return retry(async () => {
    const result = await client.storage.from(BUCKET).upload(path,blob,{contentType,upsert:false});
    // If a response was lost after an upload, the unique path may already exist.
    if (result.error && (Number(result.error.statusCode || result.error.status) === 409 ||
        /already exists|duplicate/i.test(result.error.message || ""))) {
      const existing = await client.storage.from(BUCKET).download(path);
      if (!existing.error && existing.data.size === blob.size) return {data:true,error:null};
    }
    return result;
  }, "Ngarkimi");
}
async function getObject(path) {
  return retry(() => client.storage.from(BUCKET).download(path), "Shkarkimi");
}

async function downloadChunked(item) {
  if (transferBusy) return feedback("appMessage","Prit të përfundojë transferimi aktual.");
  setTransferBusy(true);
  transferNotice("Mos e mbyll faqen gjatë shkarkimit.");
  const started = performance.now();
  const total = Number(item.file_size);
  transferProgress("Shkarkim",0,total,started);
  try {
    const manifest = JSON.parse(await (await getObject(item.file_path)).text());
    if (manifest.version !== 2 || manifest.size !== total || manifest.chunkBytes !== CHUNK_BYTES ||
        !Number.isSafeInteger(total) || total <= 0 || total > MAX_FILE_BYTES ||
        manifest.count !== Math.ceil(total/CHUNK_BYTES)) throw new Error("Manifesti i skedarit nuk është i vlefshëm.");
    const prefix = item.file_path.slice(0,-"/manifest.json".length);
    const chunks = [];
    let done = 0;
    for (let i=0; i<manifest.count; i++) {
      const blob = await getObject(partPath(prefix,i));
      const expected = Math.min(CHUNK_BYTES,total-done);
      if (blob.size !== expected) throw new Error(`Pjesa ${i+1} ka madhësi të pasaktë.`);
      chunks.push(blob);
      done += blob.size;
      transferNotice("Mos e mbyll faqen gjatë shkarkimit.");
      transferProgress("Shkarkim",done,total,started);
    }
    const assembled = new Blob(chunks,{type:item.mime_type || "application/octet-stream"});
    if (assembled.size !== total) throw new Error("Madhësia përfundimtare nuk përputhet.");
    const url = URL.createObjectURL(assembled);
    const a = document.createElement("a");
    a.href = url;
    a.download = item.file_name || "skedar";
    a.textContent = "Ruaj skedarin e plotë";
    a.className = "downloadReady";
    $("transferResult").appendChild(a);
    activeDownloadUrl = url;
    transferNotice("Skedari është gati. Kliko butonin blu për ta ruajtur.");
    // Use a real, persistent anchor; no async popup or synthetic click.
    $("transferPanel").scrollIntoView({block:"center",behavior:"smooth"});
  } catch (error) {
    transferNotice("Shkarkimi dështoi: " + error.message);
  } finally { setTransferBusy(false); }
}

function setStatus(text, online=false) {
  $("status").textContent = text;
  $("status").classList.toggle("online", online);
}
function feedback(id, message) { $(id).textContent = message || ""; }
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
function niceDate(value) {
  return new Date(value).toLocaleString("sq-AL", {dateStyle:"medium",timeStyle:"short"});
}
function fileIcon(mime="") {
  mime = mime || "";
  if (mime.startsWith("image/")) return "🖼️";
  if (mime.startsWith("video/")) return "🎬";
  if (mime === "application/pdf") return "📕";
  return "📎";
}
function showSignedOut() {
  $("authPanel").classList.remove("hidden");
  $("appPanel").classList.add("hidden");
  setStatus("OFFLINE");
}
function showSignedIn(user) {
  $("authPanel").classList.add("hidden");
  $("appPanel").classList.remove("hidden");
  $("userEmail").textContent = user.email || "Llogari e lidhur";
  setStatus("ONLINE", true);
}

async function loadFeed() {
  const { data, error } = await client.from("dc_items")
    .select("id,created_at,kind,body,file_name,file_path,mime_type,file_size")
    .order("created_at", {ascending:false}).limit(100);
  if (error) throw error;
  const feed = $("feed");
  if (!data?.length) {
    feed.innerHTML = '<p class="muted">Ende nuk ka mesazhe ose skedarë.</p>';
    return;
  }
  feed.innerHTML = "";
  for (const item of data) {
    const el = document.createElement("article");
    el.className = "item";
    const type = item.kind === "text" ? "MESAZH" : "SKEDAR";
    let content = `<div class="itemTop"><span class="itemType">${type}</span><time class="itemTime">${escapeHtml(niceDate(item.created_at))}</time></div>`;
    if (item.kind === "text") {
      content += `<p class="itemText">${escapeHtml(item.body)}</p>`;
    } else {
      const size = item.file_size ? `${(item.file_size/1024/1024).toFixed(2)} MB` : "";
      content += `<p class="itemText">${fileIcon(item.mime_type)} ${escapeHtml(item.file_name)} <span class="muted tiny">${size}</span></p>
        <div class="fileActions"><a href="#" data-open="${escapeHtml(item.id)}">${isChunked(item.file_path) ? "Shkarko skedarin e plotë" : "Shkarko skedarin"}</a>${isChunked(item.file_path) ? "" : `<a href="#" data-preview="yes" data-open="${escapeHtml(item.id)}">Hap / shiko</a>`}</div>`;
    }
    el.innerHTML = content;
    feed.appendChild(el);
  }
  feed.querySelectorAll("[data-open]").forEach(link => link.addEventListener("click", async e => {
    // Let the browser follow the signed URL directly on a second click.
    if (link.dataset.readyUntil && Date.now() < Number(link.dataset.readyUntil)) return;
    e.preventDefault();
    link.href = "#";
    const item = data.find(row => String(row.id) === link.getAttribute("data-open"));
    if (!item) return;
    if (isChunked(item.file_path)) return downloadChunked(item);
    if (link.dataset.loading === "yes") return;
    link.dataset.loading = "yes";
    link.textContent = "Po përgatitet...";
    try {
      const preview = link.dataset.preview === "yes";
      const signed = await client.storage.from(BUCKET).createSignedUrl(
        item.file_path, 300, preview ? {} : {download: item.file_name || true});
      if (signed.error) throw signed.error;
      if (!signed.data?.signedUrl) throw new Error("Lidhja e shkarkimit mungon.");
      link.href = signed.data.signedUrl;
      link.dataset.readyUntil = String(Date.now() + 285000);
      if (preview) { link.target = "_blank"; link.rel = "noopener noreferrer"; }
      link.textContent = preview ? "Hap skedarin (kliko përsëri)" : "Ruaj skedarin (kliko përsëri)";
      // No window.open after await: Safari and Chrome may block it.
      // A real second tap provides browser user activation.
    } catch (error) {
      link.textContent = link.dataset.preview === "yes" ? "Hap / shiko" : "Shkarko skedarin";
      feedback("appMessage", "Shkarkimi dështoi: " + error.message);
    } finally {
      delete link.dataset.loading;
    }
  }));
}

async function refresh() {
  try { await loadFeed(); feedback("appMessage",""); }
  catch (e) { feedback("appMessage","Gabim gjatë leximit: " + e.message); }
}
function subscribeRealtime() {
  if (realtimeChannel) client.removeChannel(realtimeChannel);
  realtimeChannel = client.channel("domi-connect-feed")
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"dc_items"},() => refresh())
    .subscribe();
}

async function initSession() {
  const {data:{session},error} = await client.auth.getSession();
  if (error) feedback("authMessage",error.message);
  if (session?.user) {
    showSignedIn(session.user);
    await refresh();
    subscribeRealtime();
  } else showSignedOut();
}

async function signIn() {
  feedback("authMessage","");
  const email = $("email").value.trim(), password = $("password").value;
  if (!email || !password) return feedback("authMessage","Plotëso email-in dhe fjalëkalimin.");
  const {data,error} = await client.auth.signInWithPassword({email,password});
  if (error) return feedback("authMessage",error.message);
  showSignedIn(data.user); await refresh(); subscribeRealtime();
}
async function signUp() {
  feedback("authMessage","");
  const email = $("email").value.trim(), password = $("password").value;
  if (!email || password.length < 12) return feedback("authMessage","Vendos email dhe fjalëkalim me të paktën 12 karaktere.");
  const {data,error} = await client.auth.signUp({email,password});
  if (error) return feedback("authMessage",error.message);
  if (!data.session) feedback("authMessage","Kontrollo email-in për të konfirmuar llogarinë, pastaj hyr.");
  else { showSignedIn(data.user); await refresh(); subscribeRealtime(); }
}
async function sendText() {
  const body = $("messageInput").value.trim();
  if (!body) return feedback("appMessage","Shkruaj një mesazh para dërgimit.");
  $("sendMessageBtn").disabled = true;
  const {error} = await client.from("dc_items").insert({kind:"text",body});
  $("sendMessageBtn").disabled = false;
  if (error) return feedback("appMessage","Mesazhi nuk u dërgua: " + error.message);
  $("messageInput").value = "";
  await refresh();
  feedback("appMessage","Mesazhi u dërgua.");
}
async function uploadFile() {
  if (transferBusy) return;
  const file = $("fileInput").files?.[0];
  if (!file) return feedback("appMessage","Zgjidh një skedar.");
  if (file.size > MAX_FILE_BYTES) return feedback("appMessage","Skedari kalon kufirin 500 MB.");
  setTransferBusy(true);
  transferNotice("Mos e mbyll faqen gjatë ngarkimit.");
  const started = performance.now();
  transferProgress("Ngarkim",0,file.size,started);
  const attempted = [];
  let publishing = false;
  try {
    const {data:{user},error:userError} = await client.auth.getUser();
    if (userError || !user) throw new Error("Sesioni ka skaduar. Hyr përsëri.");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100) || "file";
    const mime = file.type || "application/octet-stream";
    let path;
    if (file.size <= LEGACY_FILE_BYTES) {
      path = `${user.id}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      attempted.push(path);
      await putObject(path,file,mime);
      transferProgress("Ngarkim",file.size,file.size,started);
    } else {
      const prefix = `${user.id}/dc-v2-${crypto.randomUUID()}`;
      const count = Math.ceil(file.size/CHUNK_BYTES);
      for (let i=0; i<count; i++) {
        const end = Math.min(file.size,(i+1)*CHUNK_BYTES);
        const blob = file.slice(i*CHUNK_BYTES,end,"application/octet-stream");
        const part = partPath(prefix,i);
        attempted.push(part);
        await putObject(part,blob,"application/octet-stream");
        transferProgress("Ngarkim",end,file.size,started);
        transferNotice(`Pjesa ${i+1}/${count} u ngarkua. Mos e mbyll faqen.`);
      }
      path = `${prefix}/manifest.json`;
      const manifest = new Blob([JSON.stringify({version:2,size:file.size,chunkBytes:CHUNK_BYTES,count})],{type:"application/json"});
      attempted.push(path);
      await putObject(path,manifest,"application/json");
    }
    transferNotice("Po regjistrohet skedari...");
    publishing = true;
    const {error:rowError} = await client.from("dc_items").insert({
      kind:"file",file_name:file.name,file_path:path,mime_type:mime,file_size:file.size
    });
    if (rowError) {
      // A network error could mean the row was actually created.
      const {data:rows,error:checkError} = await client.from("dc_items").select("id").eq("file_path",path).limit(1);
      if (checkError) throw new Error("Regjistrimi nuk u konfirmua; rifresko materialet para riprovimit.");
      if (!rows?.length) { publishing = false; throw rowError; }
    }
    $("fileInput").value = "";
    $("fileName").textContent = "Asnjë skedar i zgjedhur";
    transferProgress("Ngarkim",file.size,file.size,started);
    await refresh();
    transferNotice("Skedari u dërgua me sukses.");
  } catch (error) {
    let extra = "";
    if (attempted.length && !publishing) {
      try {
        const {error:cleanupError} = await client.storage.from(BUCKET).remove(attempted);
        if (cleanupError) throw cleanupError;
      } catch {
        extra = " Disa pjesë mund të kenë mbetur në Storage; kontrollo hapësirën.";
      }
    }
    transferNotice("Ngarkimi dështoi: " + error.message + extra);
  } finally { setTransferBusy(false); }
}

async function signOut() {
  clearDownload();
  $("transferPanel").classList.add("hidden");
  await client.auth.signOut();
  if (realtimeChannel) client.removeChannel(realtimeChannel);
  showSignedOut();
}

$("fileInput").addEventListener("change", () => {
  $("fileName").textContent = $("fileInput").files?.[0]?.name || "Asnjë skedar i zgjedhur";
});
$("signInBtn").addEventListener("click",signIn);
$("signUpBtn").addEventListener("click",signUp);
$("sendMessageBtn").addEventListener("click",sendText);
$("uploadBtn").addEventListener("click",uploadFile);
$("refreshBtn").addEventListener("click",refresh);
$("signOutBtn").addEventListener("click",signOut);

if (!configured || !window.supabase) {
  $("setupNotice").classList.remove("hidden");
  $("authPanel").classList.remove("hidden");
  $("signInBtn").disabled = true; $("signUpBtn").disabled = true;
  setStatus("SETUP");
} else {
  client = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  initSession();
}

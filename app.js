// DOMI CONNECT - frontend MVP.
// Vendos këtu URL-në dhe anon/public key të projektit Supabase.
// Mos vendos kurrë service_role key në këtë skedar.
const SUPABASE_URL = "https://lfwfuhjncntqojpszkne.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_2PHnO9BqHQHLPqfTwbcn3A_F7df2iF9";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const BUCKET = "domi-files";

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_ANON_KEY.includes("PASTE_") &&
  !SUPABASE_URL.includes("PASTE_");

let client = null;
let realtimeChannel = null;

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
        <div class="fileActions"><a href="#" data-open="${escapeHtml(item.file_path)}">Hap / shiko skedarin</a></div>`;
    }
    el.innerHTML = content;
    feed.appendChild(el);
  }
  feed.querySelectorAll("[data-open]").forEach(link => link.addEventListener("click", async e => {
    e.preventDefault();
    const path = link.getAttribute("data-open");
    const {data,error} = await client.storage.from(BUCKET).createSignedUrl(path, 60);
    if (error) return feedback("appMessage", "Nuk u hap skedari: " + error.message);
    window.open(data.signedUrl, "_blank", "noopener");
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
  const file = $("fileInput").files?.[0];
  if (!file) return feedback("appMessage","Zgjidh një skedar.");
  if (file.size > MAX_FILE_BYTES) return feedback("appMessage","Skedari kalon kufirin 25 MB.");
  $("uploadBtn").disabled = true;
  feedback("appMessage","Po ngarkohet...");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100);
  const path = `${client.auth.getUser ? "user" : "user"}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  // Storage RLS policy requires the first folder to equal the authenticated user UUID.
  const {data:{user},error:userError} = await client.auth.getUser();
  if (userError || !user) {
    $("uploadBtn").disabled = false;
    return feedback("appMessage","Sesioni ka skaduar. Hyr përsëri.");
  }
  const userPath = `${user.id}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  const {error:uploadError} = await client.storage.from(BUCKET).upload(userPath,file,{contentType:file.type || "application/octet-stream",upsert:false});
  if (uploadError) {
    $("uploadBtn").disabled = false;
    return feedback("appMessage","Ngarkimi dështoi: " + uploadError.message);
  }
  const {error:rowError} = await client.from("dc_items").insert({
    kind:"file",file_name:file.name,file_path:userPath,
    mime_type:file.type || "application/octet-stream",file_size:file.size
  });
  $("uploadBtn").disabled = false;
  if (rowError) {
    await client.storage.from(BUCKET).remove([userPath]);
    return feedback("appMessage","Skedari u ngarkua, por regjistrimi dështoi: " + rowError.message);
  }
  $("fileInput").value = ""; $("fileName").textContent = "Asnjë skedar i zgjedhur";
  await refresh(); feedback("appMessage","Skedari u dërgua.");
}

async function signOut() {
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

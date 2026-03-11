const API_BASE = "http://localhost:3000";

function showPage(pageId) {
  document.querySelectorAll('.container, .form-container').forEach(div => div.classList.add('hidden'));
  const el = document.getElementById(pageId);
  if (!el) return;
  el.classList.remove('hidden');
  if (pageId === 'viewPetsPage') displayPets();
  if (pageId === 'profilePage') renderProfile();
}

function getCurrentUser() {
  try { return JSON.parse(localStorage.getItem('pet_app_user')); } catch { return null; }
}
function setCurrentUser(u) { localStorage.setItem('pet_app_user', JSON.stringify(u)); }
function clearCurrentUser() { localStorage.removeItem('pet_app_user'); }

// Add Pet (multipart form) - include owner_id if logged in
document.getElementById("addPetForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const form = new FormData();
  form.append("name", document.getElementById("petName").value.trim());
  form.append("age", document.getElementById("petAge").value);
  form.append("type", document.getElementById("petType").value.trim());
  form.append("breed", document.getElementById("petBreed").value.trim());
  form.append("description", document.getElementById("petDesc").value.trim());
  form.append("phone", document.getElementById("petPhone").value.trim());
  form.append("health", document.getElementById("petHealth").value.trim());
  form.append("location", document.getElementById("petLocation").value.trim());
  const fileInput = document.getElementById("petImage");
  if (fileInput && fileInput.files && fileInput.files[0]) form.append("image", fileInput.files[0]);

  const user = getCurrentUser();
  if (user && user.id) form.append("owner_id", user.id);

  try {
    const res = await fetch(`${API_BASE}/api/pets`, { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || JSON.stringify(data));
    alert(data.message || "Pet added");
    this.reset();
    showPage("homePage");
  } catch (err) {
    console.error(err);
    alert("Failed to add pet. See console.");
  }
});

// Display pets
let selectedPetId = null;
async function displayPets() {
  try {
    const res = await fetch(`${API_BASE}/api/pets`);
    const pets = await res.json();
    const petList = document.getElementById("petList"); petList.innerHTML = "";
    if (!Array.isArray(pets) || pets.length === 0) { petList.innerHTML = "<p>No pets available yet.</p>"; return; }
    pets.forEach(p => {
      const card = document.createElement("div"); card.className = "pet-card";
      const img = p.image_url ? `<img src="${API_BASE}${p.image_url}" alt="${escape(p.name)}">` : "";
      // <-- show ID beside name here
      card.innerHTML = `${img}
        <div>
          <h2>${escape(p.name)} <small style="color:#666;font-weight:normal;">(#${escape(String(p.id || ""))})</small></h2>
          <p><strong>Type:</strong> ${escape(p.type||"")}</p>
          <p><strong>Breed:</strong> ${escape(p.breed||"")}</p>
          <p><strong>Age:</strong> ${escape(String(p.age||""))} years</p>
          <p><strong>Contact:</strong> ${escape(p.phone||"")}</p>
          <button class="adopt-btn">Adopt</button>
        </div>`;
      card.querySelector(".adopt-btn").addEventListener("click", () => {
        selectedPetId = p.id;
        document.getElementById("selectedPetName").innerText = `Applying for: ${p.name}`;
        const user = getCurrentUser();
        if (user && user.phone) document.getElementById("phone").value = user.phone;
        showPage("adoptPetPage");
      });
      petList.appendChild(card);
    });
  } catch (err) { console.error(err); document.getElementById("petList").innerHTML = "<p>Failed to load pets.</p>"; }
}

// Adopt form submit
document.getElementById("adoptPetForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  if (!selectedPetId) return alert("Click Adopt on a pet first.");
  const payload = {
    pet_id: selectedPetId,
    applicant_name: (getCurrentUser() && getCurrentUser().full_name) ? getCurrentUser().full_name : null,
    phone: document.getElementById("phone").value.trim(),
    reason: document.getElementById("reason").value.trim(),
    experience: document.getElementById("experience").value.trim(),
    location: document.getElementById("location").value.trim(),
    agreed: !!document.getElementById("agreed").checked
  };
  try {
    const res = await fetch(`${API_BASE}/api/adopt`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || JSON.stringify(data));
    alert(data.message || "Application sent");
    this.reset(); selectedPetId = null; showPage("homePage");
  } catch (err) { console.error(err); alert("Failed to send application."); }
});

// Create account
document.getElementById("createAccountForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const full_name = document.getElementById("fullName").value.trim();
  const email = document.getElementById("email").value.trim();
  const phone = document.getElementById("phoneNumber").value.trim();
  const address = document.getElementById("fullAddress").value.trim();
  const password = (document.getElementById("signupPassword") || document.getElementById("password")).value;
  const confirm = document.getElementById("confirmPassword").value;
  const aadharEl = document.getElementById("aadharId");
  if (password !== confirm) return alert("Passwords do not match");
  if (!aadharEl || !aadharEl.files || !aadharEl.files[0]) return alert("Please upload Aadhar PNG.");
  const aFile = aadharEl.files[0];
  if (!aFile.name.toLowerCase().endsWith('.png')) return alert("Aadhar must be .png (server must store it).");
  // send JSON with aadhar_id as filename (server: later implement multipart store)
  try {
    const res = await fetch(`${API_BASE}/api/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ full_name, email, phone, address, password, aadhar_id: aFile.name })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || JSON.stringify(data));
    alert(data.message || "Account created");
    this.reset();
    showPage("loginPage");
  } catch (err) { console.error(err); alert("Failed to register"); }
});

// Login
document.getElementById("loginForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  try {
    const res = await fetch(`${API_BASE}/api/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) { alert(data.error || "Login failed"); return; }
    // store user and show profile
    setCurrentUser(data.user);
    alert("Login successful");
    showPage("profilePage");
  } catch (err) { console.error(err); alert("Login failed"); }
});

// Render profile: fetch pets that owner owns and fetch adoptions, display only apps for those pets
async function renderProfile() {
  const user = getCurrentUser();
  const details = document.getElementById("profileDetails");
  const myPetsList = document.getElementById("myPetsList");
  const ownerApplications = document.getElementById("ownerApplications");
  if (!user) { details.innerHTML = "<p>Please login</p>"; myPetsList.innerHTML = ""; ownerApplications.innerHTML = ""; return; }
  details.innerHTML = `<p><strong>Name:</strong> ${escape(user.full_name || "")}</p>
                       <p><strong>Email:</strong> ${escape(user.email || "")}</p>`;
  // fetch pets by owner
  try {
    const petsRes = await fetch(`${API_BASE}/api/pets?owner_id=${user.id}`);
    const pets = await petsRes.json();
    myPetsList.innerHTML = "";
    if (!Array.isArray(pets) || pets.length === 0) myPetsList.innerHTML = "<p>No pets uploaded by you.</p>";
    else {
      pets.forEach(p => {
        const div = document.createElement("div"); div.className = "pet-card";
        // show ID beside name in profile as requested
        div.innerHTML = `${p.image_url ? `<img src="${API_BASE}${p.image_url}" alt="${escape(p.name)}">` : ""}
                         <div>
                           <h3>${escape(p.name)} <small style="color:#666;font-weight:normal;">(#${escape(String(p.id || ""))})</small></h3>
                           <p>${escape(p.type || "")} - ${escape(p.breed || "")}</p>
                         </div>`;
        myPetsList.appendChild(div);
      });
    }
    // fetch all adoptions and filter
    const appsRes = await fetch(`${API_BASE}/api/adoptions`);
    const apps = await appsRes.json();
    const myPetIds = new Set((pets||[]).map(x => x.id));
    const myApps = (apps || []).filter(a => myPetIds.has(a.pet_id));
    ownerApplications.innerHTML = "";
    if (myApps.length === 0) ownerApplications.innerHTML = "<p>No applications for your pets yet.</p>";
    else myApps.forEach(a => {
      const d = document.createElement("div"); d.className = "pet-card";
      d.innerHTML = `<p><strong>Pet ID:</strong> ${a.pet_id}</p>
                     <p><strong>Applicant:</strong> ${escape(a.applicant_name || "")} (${escape(a.applicant_phone||a.phone||"")})</p>
                     <p><strong>Reason:</strong> ${escape(a.reason || "")}</p>`;
      ownerApplications.appendChild(d);
    });
  } catch (err) { console.error(err); myPetsList.innerHTML = "<p>Failed to load profile data.</p>"; ownerApplications.innerHTML = ""; }
}

function escape(s){ return (s==null) ? "" : String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }

// Initial page
document.addEventListener("DOMContentLoaded", () => {
  const u = getCurrentUser();
  if (u) showPage("profilePage"); else showPage("homePage");
});

// forgot handler (frontend)
document.getElementById("forgotPasswordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("resetEmail").value;
  if (!email) return alert("Please enter your email.");

  try {
    const res = await fetch("http://localhost:3000/api/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    alert(data.message || 'If that email exists, a reset link has been sent.');
    showPage('loginPage');
  } catch (err) {
    console.error(err);
    alert('Failed to request reset email');
  }
});









// ==========================================
// 0. KONFIGURASI DATABASE FIREBASE & TELEGRAM
// ==========================================
// Tempel URL Firebase Anda di bawah ini (TANPA garis miring '/' di akhir)
const FIREBASE_URL = "https://monitoringserver-950f7-default-rtdb.asia-southeast1.firebasedatabase.app";

const TELEGRAM_BOT_TOKEN = "6057069824";
const TELEGRAM_CHAT_ID = "9174872017:AAE_Ocyf0cac199xFZssvFvhil-QBZ1Dlow";

let isRegisterMode = false;

const loginSection = document.getElementById("login-section");
const dashboardSection = document.getElementById("dashboard-section");
const authForm = document.getElementById("auth-form");
const authMessage = document.getElementById("auth-message");

window.onload = function() {
    const loggedUser = sessionStorage.getItem("loggedInUser");
    if (loggedUser) {
        showDashboard(loggedUser);
    }
};

function toggleAuthMode() {
    isRegisterMode = !isRegisterMode;
    authMessage.classList.add("hidden");
    
    if (isRegisterMode) {
        document.getElementById("auth-title").innerText = "Daftar Akun Operator";
        document.getElementById("auth-subtitle").innerText = "Buat akun tim di database cloud";
        document.getElementById("auth-submit-btn").innerText = "Simpan & Daftar";
        document.getElementById("toggle-text").innerText = "Sudah punya akun?";
        document.getElementById("toggle-btn").innerText = "Login di sini";
    } else {
        document.getElementById("auth-title").innerText = "Akses Ruang Server";
        document.getElementById("auth-subtitle").innerText = "Silakan masuk untuk memantau telemetri";
        document.getElementById("auth-submit-btn").innerText = "Masuk ke Dashboard";
        document.getElementById("toggle-text").innerText = "Belum punya akun operator?";
        document.getElementById("toggle-btn").innerText = "Daftar di sini";
    }
}

authForm.addEventListener("submit", async function(e) {
    e.preventDefault();
    const user = document.getElementById("username").value.trim().toLowerCase();
    const pass = document.getElementById("password").value.trim();
    const submitBtn = document.getElementById("auth-submit-btn");

    submitBtn.disabled = true;
    submitBtn.innerText = "Memproses...";

    try {
        // Ambil data user dari Firebase
        const response = await fetch(`${FIREBASE_URL}/users/${user}.json`);
        const existingUser = await response.json();

        if (isRegisterMode) {
            if (existingUser) {
                showMessage("⚠️ Username sudah terdaftar di database! Gunakan nama lain.", "text-red-600");
            } else {
                // Simpan akun baru ke Firebase
                await fetch(`${FIREBASE_URL}/users/${user}.json`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ username: user, password: pass, createdAt: new Date().toISOString() })
                });
                showMessage("✅ Akun berhasil disimpan ke cloud! Mengalihkan ke login...", "text-emerald-600");
                setTimeout(() => {
                    toggleAuthMode();
                    document.getElementById("password").value = "";
                }, 1200);
            }
        } else {
            if (existingUser && existingUser.password === pass) {
                sessionStorage.setItem("loggedInUser", user);
                authMessage.classList.add("hidden");
                showDashboard(user);
            } else {
                showMessage("❌ Username atau password salah!", "text-red-600");
            }
        }
    } catch (error) {
        showMessage("⚠️ Gagal terhubung ke database Firebase. Periksa URL Firebase Anda.", "text-red-600");
        console.error(error);
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerText = isRegisterMode ? "Simpan & Daftar" : "Masuk ke Dashboard";
    }
});

function showMessage(text, colorClass) {
    authMessage.innerText = text;
    authMessage.className = `text-xs font-semibold p-2.5 rounded-lg bg-slate-50 ${colorClass}`;
    authMessage.classList.remove("hidden");
}

function showDashboard(username) {
    loginSection.classList.add("hidden");
    dashboardSection.classList.remove("hidden");
    document.getElementById("active-user-label").innerText = `Operator: ${username}`;
    loadHistoryFromFirebase(); 
    connectMQTT();
}

function logout() {
    sessionStorage.removeItem("loggedInUser");
    stopAlarmSound();
    location.reload();
}

let audioCtx = null;
let alarmInterval = null;
let isMuted = false;

function playBeep() {
    if (isMuted) return;
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
    
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.4);
}

function startAlarmSound() {
    if (!alarmInterval && !isMuted) {
        playBeep();
        alarmInterval = setInterval(playBeep, 1000);
    }
}

function stopAlarmSound() {
    if (alarmInterval) {
        clearInterval(alarmInterval);
        alarmInterval = null;
    }
}

function toggleMuteAlarm() {
    isMuted = !isMuted;
    const muteBtn = document.getElementById("mute-btn");
    if (isMuted) {
        stopAlarmSound();
        muteBtn.innerText = "🔊 Aktifkan Suara Alarm";
    } else {
        startAlarmSound();
        muteBtn.innerText = "🔇 Matikan Suara Alarm";
    }
}

const MQTT_HOST = "test.mosquitto.org";
const MQTT_PORT = 8081; 
const TOPIC_SUHU = "server/ruang1/suhu";
const TOPIC_HUM = "server/ruang1/kelembaban";

const clientId = "WebClient-" + Math.random().toString(16).substr(2, 8);
const client = new Paho.MQTT.Client(MQTT_HOST, MQTT_PORT, clientId);

client.onConnectionLost = onConnectionLost;
client.onMessageArrived = onMessageArrived;

function connectMQTT() {
    client.connect({
        onSuccess: onConnect,
        onFailure: onFailure,
        useSSL: true
    });
}

function onConnect() {
    const badge = document.getElementById("status-badge");
    badge.innerText = "● Terhubung (Online)";
    badge.className = "px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30";
    client.subscribe(TOPIC_SUHU);
    client.subscribe(TOPIC_HUM);
}

function onFailure() {
    const badge = document.getElementById("status-badge");
    badge.innerText = "● Gagal Terkoneksi";
    badge.className = "px-3.5 py-1.5 rounded-full text-xs font-semibold bg-red-500/20 text-red-300 border border-red-500/30";
}

function onConnectionLost(responseObject) {
    if (responseObject.errorCode !== 0) {
        const badge = document.getElementById("status-badge");
        badge.innerText = "● Terputus";
        badge.className = "px-3.5 py-1.5 rounded-full text-xs font-semibold bg-red-500/20 text-red-300 border border-red-500/30";
    }
}

let minTemp = null;
let maxTemp = null;
let latestTemp = "--";
let latestHum = "--";
let logHistory = [];

// Simpan setiap pembacaan baru ke Firebase secara otomatis
function saveLogToFirebase(record) {
    fetch(`${FIREBASE_URL}/logs_suhu.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record)
    }).catch(err => console.error("Gagal tersimpan ke Firebase:", err));
}

async function loadHistoryFromFirebase() {
    try {
        const res = await fetch(`${FIREBASE_URL}/logs_suhu.json?orderBy="$key"&limitToLast=30`);
        const data = await res.json();
        if (!data) return;

        Object.values(data).forEach(item => {
            renderLogRow(item.waktu, item.suhu, item.kelembaban, item.status);
            logHistory.push(item);
        });
    } catch (err) {
        console.error("Gagal memuat riwayat dari Firebase:", err);
    }
}

function onMessageArrived(message) {
    const now = new Date();
    const timeShort = now.toLocaleTimeString();
    const fullTimestamp = `${now.toLocaleDateString('id-ID')} ${timeShort}`;
    const val = parseFloat(message.payloadString);
    
    document.getElementById("last-update").innerText = `Pembaruan terakhir: ${timeShort}`;

    if (message.destinationName === TOPIC_SUHU) {
        latestTemp = val;
        document.getElementById("val-suhu").innerText = val.toFixed(1);
        
        if (minTemp === null || val < minTemp) minTemp = val;
        if (maxTemp === null || val > maxTemp) maxTemp = val;
        document.getElementById("min-suhu").innerText = `${minTemp.toFixed(1)} °C`;
        document.getElementById("max-suhu").innerText = `${maxTemp.toFixed(1)} °C`;

        updateChart(timeShort, val, null);

        const alertElem = document.getElementById("alert-suhu");
        const dangerBanner = document.getElementById("danger-banner");
        const cardSuhu = document.getElementById("card-suhu");
        let statusText = "Optimal (Normal)";

        if (val > BATAS_SUHU_AMAN) {
            statusText = "BAHAYA (Panas)";
            alertElem.innerText = "⚠️ BAHAYA: Suhu Melebihi Batas Aman!";
            alertElem.className = "mt-4 text-xs font-bold text-red-600";
            dangerBanner.classList.remove("hidden");
            cardSuhu.classList.add("border-red-500", "bg-red-50");
            startAlarmSound();
            sendTelegramAlert(val, latestHum);
        } else {
            alertElem.innerText = "✅ Status: Optimal (Normal)";
            alertElem.className = "mt-4 text-xs font-semibold text-emerald-600";
            dangerBanner.classList.add("hidden");
            cardSuhu.classList.remove("border-red-500", "bg-red-50");
            stopAlarmSound();
            isMuted = false;
            document.getElementById("mute-btn").innerText = "🔇 Matikan Suara Alarm";
        }

        const newRecord = { waktu: fullTimestamp, suhu: val.toFixed(1), kelembaban: latestHum, status: statusText };
        logHistory.push(newRecord);
        renderLogRow(fullTimestamp, val.toFixed(1), latestHum, statusText);
        saveLogToFirebase(newRecord); 
    } 
    else if (message.destinationName === TOPIC_HUM) {
        latestHum = val.toFixed(1);
        document.getElementById("val-kelembaban").innerText = val.toFixed(1);
        updateChart(timeShort, null, val);
    }
}

function renderLogRow(time, temp, hum, status) {
    const emptyRow = document.getElementById("empty-row");
    if (emptyRow) emptyRow.remove();

    const tbody = document.getElementById("log-table-body");
    const row = document.createElement("tr");
    const badgeClass = status.includes("BAHAYA") 
        ? "bg-red-100 text-red-700 font-bold" 
        : "bg-emerald-100 text-emerald-700 font-medium";

    row.innerHTML = `
        <td class="py-2.5 px-4 text-slate-600 font-mono text-xs">${time}</td>
        <td class="py-2.5 px-4 font-bold text-slate-800">${temp} °C</td>
        <td class="py-2.5 px-4 text-blue-600 font-semibold">${hum} %</td>
        <td class="py-2.5 px-4"><span class="px-2.5 py-1 rounded-full text-xs ${badgeClass}">${status}</span></td>
    `;
    tbody.insertBefore(row, tbody.firstChild);
}

function exportToCSV() {
    if (logHistory.length === 0) {
        alert("Belum ada data riwayat untuk diunduh!");
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,Waktu,Suhu (C),Kelembaban (%),Status\n";
    logHistory.forEach(item => {
        csvContent += `"${item.waktu}",${item.suhu},${item.kelembaban},${item.status}\n`;
    });

    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `Laporan_Suhu_Server_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

const ctx = document.getElementById('tempChart').getContext('2d');
const chart = new Chart(ctx, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            { label: 'Suhu (°C)', borderColor: '#ef4444', backgroundColor: 'rgba(239, 68, 68, 0.1)', data: [], fill: true, tension: 0.35 },
            { label: 'Kelembaban (%)', borderColor: '#2563eb', backgroundColor: 'rgba(37, 99, 235, 0.1)', data: [], fill: true, tension: 0.35 }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { x: { grid: { display: false } }, y: { beginAtZero: false } }
    }
});

function updateChart(label, tempValue, humValue) {
    if (chart.data.labels.length > 15) {
        chart.data.labels.shift();
        chart.data.datasets[0].data.shift();
        chart.data.datasets[1].data.shift();
    }
    if (tempValue !== null) {
        chart.data.labels.push(label);
        chart.data.datasets[0].data.push(tempValue);
    }
    if (humValue !== null && tempValue === null) {
        chart.data.datasets[1].data.push(humValue);
    }
    chart.update();
}

let lastTelegramAlert = 0;
const TELEGRAM_COOLDOWN = 60000; 

function sendTelegramAlert(suhu, kelembaban) {
    const now = Date.now();
    if (now - lastTelegramAlert < TELEGRAM_COOLDOWN) return; 
    lastTelegramAlert = now;

    const pesan = `🚨 *PERINGATAN SUHU RUANG SERVER!*\n\n` +
                  `🌡️ *Suhu:* ${suhu.toFixed(1)} °C (Melewati batas 27°C)\n` +
                  `💧 *Kelembaban:* ${kelembaban} %\n` +
                  `⏰ *Waktu:* ${new Date().toLocaleTimeString()}\n\n` +
                  `Segera periksa sistem pendingin (AC) ruang server!`;

    const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;

    fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            chat_id: TELEGRAM_CHAT_ID,
            text: pesan,
            parse_mode: "Markdown"
        })
    }).catch(err => console.error("Error koneksi Telegram:", err));
}
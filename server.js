const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require('puppeteer');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'db.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Blacklisted words
const BLACKLIST = [
  'xeno', 'oç', 'orospu çocuğu', 'anan', 'mod', 'ananı sikim', 'oc', 'sıktı geç', 'orospu', 'yarrak', 'yarak', 'piç', 'ibne', 'mal', 'sıktı', 'salak', 'aptal', 'amcik', 'amcık', 'çöp', 'ibine', 'porno', 'yavşak', 'ananısikim', 'geç', 'amına', 'yarranı', 'yarrani', 'o.ç', 'o ç', 'sikeyim', 'sikim', 'pezevenk', 'yarram', 'ölüyor', 'sıqtı', 'rp', 'low rp', 'bok rp', 'oruspu', 'gg', 'drop', 'sikik', 'sg', 'deprem', 'sikiyim', 'skm', 'sus', 'göt', 'sikin', 'siksin', 'orspu', 'orusbu', 'oruzbu', 'sikeym', 'ağlama', 'sikerim', 'annesiz', 'amınoğlu', 'Swain', 'ağla', 'aglama', 'kafi', 'orsbu', 'kes', 'domali', 'mali', 'orospi', 'sikiş', 'orosbu', 'aminoğlu', 'aminoğli', 'bb', 'fb', 'bjk', 'koyduk', 'çaktık', 'kartal', 'pkk', 'döl', 'Swanio', 'cam', 'oyna', 'siyahi', 'boş', 'saray', 'sakso', 'enayi', 'enai', 'cc', 'pic', 'yazsın', 'GHOST', 'eray', 'çık', 'yakup', 'cık', 'm4l', 'yazsin', 'gec', 'keydrop', '⠛', '⠛⠁⣙⠿⠿⠋', 'gay', 'oe'
];

// Memory database
let db = { posts: [], logs: [], moderators: ['uzgunbasur', 'mod_kngl', 'mod_social'] };

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (!db.moderators) db.moderators = ['uzgunbasur', 'mod_kngl', 'mod_social'];
    } else {
      saveDB();
    }
  } catch (err) {
    console.error('Error loading DB:', err);
  }
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving DB:', err);
  }
}

function addLog(message) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    message
  };
  db.logs.push(logEntry);
  if (db.logs.length > 500) db.logs.shift(); // Cap logs
  saveDB();
  console.log(`[BOT LOG] ${message}`);
  // Notify SSE clients
  sendToClients({ type: 'log', data: logEntry });
}

loadDB();

// Server-Sent Events (SSE) for Real-Time UI Updates
let clients = [];
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  clients.push(res);
  
  // Send initial database state
  res.write(`data: ${JSON.stringify({ type: 'init', db })}\n\n`);

  req.on('close', () => {
    clients = clients.filter(c => c !== res);
  });
});

function sendToClients(data) {
  clients.forEach(c => {
    c.write(`data: ${JSON.stringify(data)}\n\n`);
  });
}

// REST APIs
app.get('/api/posts', (req, res) => {
  res.json(db.posts);
});

app.get('/api/logs', (req, res) => {
  res.json(db.logs);
});

app.get('/api/moderators', (req, res) => {
  res.json(db.moderators);
});

app.post('/api/moderators', (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== 'string') return res.status(400).json({ error: 'Invalid name' });
  
  const cleanName = name.trim();
  if (cleanName && !db.moderators.includes(cleanName)) {
    db.moderators.push(cleanName);
    saveDB();
    sendToClients({ type: 'init', db });
    addLog(`Sisteme yeni moderatör eklendi: "${cleanName}"`);
    res.json({ success: true, moderators: db.moderators });
  } else {
    res.status(400).json({ error: 'Moderator already exists or name empty' });
  }
});

app.post('/api/posts/ignore', (req, res) => {
  const { ids, moderatorName } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'Invalid IDs' });
  const activeMod = moderatorName || 'Bilinmeyen Moderatör';
  
  db.posts = db.posts.map(p => {
    if (ids.includes(p.tweetId)) {
      return { ...p, status: 'IGNORED' };
    }
    return p;
  });
  saveDB();
  sendToClients({ type: 'update', posts: db.posts });
  addLog(`${ids.length} adet gönderi Moderatör (${activeMod}) tarafından yoksayıldı.`);
  res.json({ success: true });
});

// Automation Queue
let actionQueue = [];
let isProcessingQueue = false;

app.post('/api/posts/hide', (req, res) => {
  const { actions, moderatorName } = req.body; // Array of { tweetId, ruleText }
  if (!Array.isArray(actions)) return res.status(400).json({ error: 'Invalid actions' });
  const activeMod = moderatorName || 'Bilinmeyen Moderatör';

  actions.forEach(action => {
    // Check if already in queue or processed
    const postIndex = db.posts.findIndex(p => p.tweetId === action.tweetId);
    if (postIndex !== -1) {
      db.posts[postIndex].status = 'QUEUED';
      db.posts[postIndex].selectedRule = action.ruleText;
    }
    actionQueue.push({ ...action, moderatorName: activeMod });
  });

  saveDB();
  sendToClients({ type: 'update', posts: db.posts });
  addLog(`${actions.length} adet gönderi Moderatör (${activeMod}) tarafından gizleme kuyruğuna eklendi.`);
  
  triggerQueueProcessor();
  res.json({ success: true });
});

// Bot instance reference
let browserInstance = null;
let scanPage = null;
let isScanningActive = true;

// X Cookies Config
const COOKIES = [
  {
    name: 'auth_token',
    value: '5304cf5b70bec7aa143f92d71df506bb43757e00',
    domain: '.x.com',
    path: '/',
    secure: true,
    httpOnly: true
  }
];

// Helper to find Chrome/Chromium dynamically based on OS platform
async function initBrowser() {
  if (browserInstance) return browserInstance;
  
  const platform = os.platform();
  let launchOptions = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--window-size=1280,800'
    ]
  };

  // If local Windows machine and has Chrome installed, use it as fallback
  if (platform === 'win32') {
    const localChromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    if (fs.existsSync(localChromePath)) {
      launchOptions.executablePath = localChromePath;
      addLog('Yerel Windows ortamı algılandı. Chrome kullanılıyor.');
    } else {
      addLog('Yerel Chrome bulunamadı. Varsayılan indirilen tarayıcı kullanılacak.');
    }
  } else {
    // Cloud Linux Environment
    addLog('Bulut Linux sunucusu algılandı. Puppeteer Chromium kullanılacak.');
  }

  addLog('Web tarayıcı motoru (Bulut Botu) başlatılıyor...');
  browserInstance = await puppeteer.launch(launchOptions);
  return browserInstance;
}

// Scraper Engine Loop
async function runScraperLoop() {
  try {
    const browser = await initBrowser();
    scanPage = await browser.newPage();
    await scanPage.setViewport({ width: 1280, height: 800 });
    
    // Set Cookies
    addLog('Oturum çerezleri aktarılıyor...');
    await scanPage.setCookie(...COOKIES);
    
    addLog('X Topluluk sayfası açılıyor (KNGL Social)...');
    await scanPage.goto('https://x.com/i/communities/1895084128954933746', {
      waitUntil: 'networkidle2',
      timeout: 60000
    });
    
    addLog('Topluluk sayfası başarıyla yüklendi. Tarama başlatılıyor.');
    
    while (isScanningActive) {
      if (isProcessingQueue) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        continue;
      }
      
      try {
        // 1. Check for "New Posts" pill refresh button and click it
        const pillSelector = '[data-testid="pillRefresh"]';
        const hasNewPostsPill = await scanPage.$(pillSelector);
        if (hasNewPostsPill) {
          addLog('Yeni gönderiler tespit edildi, yenileme butonuna tıklanıyor...');
          await scanPage.click(pillSelector);
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
        
        // 2. Extract tweets from page
        const scrapedTweets = await scanPage.evaluate(() => {
          const articles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
          return articles.map(article => {
            const links = Array.from(article.querySelectorAll('a'));
            let tweetId = null;
            let tweetUrl = null;
            
            for (const link of links) {
              const href = link.getAttribute('href');
              if (href && href.includes('/status/')) {
                const parts = href.split('/status/');
                if (parts[1]) {
                  tweetId = parts[1].split('?')[0];
                  tweetUrl = 'https://x.com' + href.split('?')[0];
                  break;
                }
              }
            }
            
            if (!tweetId) {
              tweetId = 'fallback_' + Math.random().toString(36).substr(2, 9);
            }
            
            const textEl = article.querySelector('[data-testid="tweetText"]');
            const text = textEl ? textEl.textContent : '';
            
            const userNamesEl = article.querySelector('[data-testid="User-Name"]');
            let authorName = 'Bilinmeyen Kullanıcı';
            let authorHandle = '@unknown';
            if (userNamesEl) {
              const spans = Array.from(userNamesEl.querySelectorAll('span'));
              if (spans.length > 0) {
                authorName = spans[0].textContent;
                const handleSpan = spans.find(s => s.textContent.startsWith('@'));
                if (handleSpan) authorHandle = handleSpan.textContent;
              }
            }
            
            const photoEls = Array.from(article.querySelectorAll('[data-testid="tweetPhoto"] img'));
            const imageLinks = photoEls.map(img => img.getAttribute('src')).filter(Boolean);
            
            const videoEl = article.querySelector('video');
            const videoPlayer = article.querySelector('[data-testid="videoPlayer"]');
            let hasVideo = !!(videoEl || videoPlayer);
            let videoThumbnail = '';
            
            if (hasVideo) {
              if (videoEl) {
                videoThumbnail = videoEl.getAttribute('poster') || '';
                const videoSrc = videoEl.getAttribute('src');
                if (videoSrc && !videoSrc.startsWith('blob:')) {
                  videoThumbnail = videoSrc;
                }
              } else if (videoPlayer) {
                const posterImg = videoPlayer.querySelector('img');
                if (posterImg) {
                  videoThumbnail = posterImg.getAttribute('src') || '';
                }
              }
            }
            
            const timeEl = article.querySelector('time');
            const timestamp = timeEl ? timeEl.getAttribute('datetime') : new Date().toISOString();
            
            return {
              tweetId,
              tweetUrl,
              authorName,
              authorHandle,
              text,
              mediaUrls: imageLinks,
              videoThumbnail,
              hasVideo,
              timestamp
            };
          });
        });
        
        let newFlagsCount = 0;
        
        // 3. Process scraped tweets
        for (const t of scrapedTweets) {
          const exists = db.posts.some(p => p.tweetId === t.tweetId);
          if (exists) continue;
          
          const lowerText = t.text.toLowerCase();
          const matchedWords = BLACKLIST.filter(word => {
            const regex = new RegExp(`\\b${word}\\b|${word}`, 'i');
            return regex.test(lowerText);
          });
          
          if (matchedWords.length > 0) {
            const newPost = {
              tweetId: t.tweetId,
              tweetUrl: t.tweetUrl || `https://x.com/i/status/${t.tweetId}`,
              authorName: t.authorName,
              authorHandle: t.authorHandle,
              text: t.text,
              mediaUrls: t.mediaUrls,
              videoThumbnail: t.videoThumbnail,
              hasVideo: t.hasVideo,
              timestamp: t.timestamp,
              flaggedWords: matchedWords,
              status: 'FLAGGED',
              selectedRule: 'Yayınlardan alakasız gönderi paylaşmamanız rica olunur.',
              detectedAt: new Date().toISOString()
            };
            
            db.posts.push(newPost);
            newFlagsCount++;
            addLog(`Şüpheli Gönderi Yakalandı: ${t.authorHandle} -> "${t.text.substring(0, 40)}..." [Kelimeler: ${matchedWords.join(', ')}]`);
          }
        }
        
        if (newFlagsCount > 0) {
          saveDB();
          sendToClients({ type: 'update', posts: db.posts });
        }
        
        // Scroll slightly
        await scanPage.evaluate(() => {
          window.scrollBy(0, 800);
        });
        await new Promise(resolve => setTimeout(resolve, 2000));
        await scanPage.evaluate(() => {
          window.scrollBy(0, -600);
        });
        
      } catch (err) {
        addLog(`Tarama döngüsü hatası: ${err.message}`);
      }
      
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  } catch (err) {
    addLog(`Kritik Bot Hatası: ${err.message}`);
    setTimeout(runScraperLoop, 30000);
  }
}

// Queue Processing Engine
async function triggerQueueProcessor() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;
  addLog('Gizleme kuyruğu işlenmeye başlanıyor...');

  try {
    const browser = await initBrowser();
    const actionPage = await browser.newPage();
    await actionPage.setViewport({ width: 1280, height: 800 });
    await actionPage.setCookie(...COOKIES);

    while (actionQueue.length > 0) {
      const action = actionQueue.shift();
      addLog(`Tweet gizleniyor: ID ${action.tweetId} (Mod: ${action.moderatorName}, Kural: ${action.ruleText})`);

      // Update post status to HIDING
      const postIndex = db.posts.findIndex(p => p.tweetId === action.tweetId);
      if (postIndex !== -1) {
        db.posts[postIndex].status = 'HIDING';
        sendToClients({ type: 'update', posts: db.posts });
      }

      try {
        const reportUrl = `https://x.com/i/report/hide_community_tweet/${action.tweetId}`;
        await actionPage.goto(reportUrl, { waitUntil: 'networkidle2', timeout: 45000 });
        await actionPage.waitForSelector('span, div', { timeout: 15000 });
        
        // Execute rule selection on the page
        const selectResult = await actionPage.evaluate((rule) => {
          const spansAndDivs = Array.from(document.querySelectorAll('span, div, [role="button"], label'));
          const targetElement = spansAndDivs.find(el => el.textContent.trim() === rule.trim());
          if (targetElement) {
            targetElement.click();
            return true;
          }
          return false;
        }, action.ruleText);

        if (!selectResult) {
          throw new Error(`Kural seçeneği bulunamadı: "${action.ruleText}"`);
        }

        addLog(`Kural seçildi, onay butonuna basılıyor...`);
        await new Promise(resolve => setTimeout(resolve, 1500)); // Sleep 1.5s to mimic human click

        // Choice Selection Next Button click
        const nextButtonSelector = '[data-testid="ChoiceSelectionNextButton"]';
        await actionPage.waitForSelector(nextButtonSelector, { timeout: 10000 });
        await actionPage.click(nextButtonSelector);

        // Sleep to allow confirmation page load
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Mark as HIDDEN
        if (postIndex !== -1) {
          db.posts[postIndex].status = 'HIDDEN';
          db.posts[postIndex].hiddenBy = action.moderatorName;
          saveDB();
          sendToClients({ type: 'update', posts: db.posts });
        }
        addLog(`Tweet başarıyla gizlendi: ID ${action.tweetId} (Silen: ${action.moderatorName})`);

      } catch (error) {
        addLog(`Gizleme Hatası (Tweet ID ${action.tweetId}): ${error.message}`);
        if (postIndex !== -1) {
          db.posts[postIndex].status = 'FAILED';
          saveDB();
          sendToClients({ type: 'update', posts: db.posts });
        }
      }

      await new Promise(resolve => setTimeout(resolve, 5000));
    }

    await actionPage.close();
  } catch (err) {
    addLog(`Kuyruk işlemci hatası: ${err.message}`);
  } finally {
    isProcessingQueue = false;
    addLog('Gizleme kuyruğu boşaltıldı.');
  }
}

// Start API & Bot
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
  runScraperLoop();
});

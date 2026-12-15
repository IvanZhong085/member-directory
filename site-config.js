/* 站台共用設定 — 分會名稱與正式網址的單一來源。
   分會名稱原本散落在 index/groups/visitor/admin/spotlight 與 sharecard.js 各自寫死,
   改一次要追七個地方且容易漏——一律改讀這一份。
   瀏覽器由各 html 以 <script> 載入(全域 SITE),Node 工具直接 import。 */
const SITE = {
  ORG_NAME:  "雲榮鑽石分會",                                        // 分會名稱(所有頁面的品牌字樣)
  BRAND_SUB: "MEMBER DIRECTORY",                                    // 品牌英文副標(標示頁面性質,非分會名)
  SITE_BASE: "https://ivanzhong085.github.io/member-directory/",    // 發布後的正式網址(QR、og、vCard 都以此為準)
  /* ── 搜尋引擎用(tools/build-member-pages.mjs 讀)───────────────────
     改完推上去,「同步網站資料」會自動重建 m/ 夥伴頁與 sitemap.xml。 */
  AREA: "雲林",             // 分會所在地,例如 "雲林"。填了會出現在每位夥伴頁的標題與描述,
                            // 讓「地區+行業」的搜尋(如「雲林 豬肉批發」)也對得上;留空就不出現。
  NETWORK_NAME: "BNI",
  REGION_NAME: "投嘉雲彰區域",
  REGION_URL: "https://www.twbni.com.tw/html/main",
  MEETING_TIME: "每週四 06:30–09:00",   // 改期時一併檢查 visitor.html 的加入行事曆功能
  MEETING_PLACE: "Zoom 線上會議",
  FOOD_GROUP_CODES: ["A1", "A2", "B1", "B2"], // 首頁對接、舊分享連結與食品專題共用
  ORG_ALIASES: ["BNI 雲榮鑽石分會", "BNI 雲榮分會", "雲榮分會", "BNI Yunjung Diamond Chapter"],
                            // 別人可能用來搜分會的其他寫法(寫進結構化資料與頁尾)
  FACEBOOK_URL: "https://www.facebook.com/profile.php?id=100076164792526",
                            // 分會 Facebook 粉絲專頁(留空就不顯示按鈕;填上去首頁/參訪頁/聚光燈/後台/m/夥伴頁與結構化資料自動帶入)
  /* Cloudflare Worker(發布中介)的網址。非機密:它只認密碼與 Origin,網址本身公開沒關係。
     visitor.html 的內嵌報名表單靠它把資料轉送到 Google 表單。 */
  RELAY_URL: "https://member-directory-relay.retetrhjj123.workers.dev",

  /* ── 流量分析(analytics.js 讀)────────────────────────────────────
     Google Analytics 4 的「評估 ID」,長得像 "G-ABC123XYZ"。留空 = 不追蹤、不載入任何 Google 程式。
     填好推上去:首頁/產業小組/參訪/貼文卡立即生效;m/ 夥伴頁由「同步網站資料」自動重建後生效。
     設定步驟見 README「流量分析」。 */
  GA4_ID: "G-S56GKQ6GHF",

  /* ── 四個外部連結(Google 表單/試算表)──────────────────────────────
     都由 tools/google-form.gs 的對應函式建立,執行後把「執行紀錄」印出的網址貼到這裡。
     ⚠ 留空不會壞掉:相關按鈕會自動隱藏或改走替代文案,填上去才出現。 */
  VISITOR_FORM_URL: "https://docs.google.com/forms/d/e/1FAIpQLScOoqaeS9M3Tq-vaaI6ic3bR1nIvnquSptsgtLiFd8a9EPIDg/viewform",
                            // 來賓參訪報名表單(createVisitorForm)→ visitor.html 的「我要報名參訪」按鈕
  MEMBER_FORM_URL: "https://docs.google.com/forms/d/e/1FAIpQLSelgxbiNLXs6JbGlCEvtS5sme7T5P2zqGpuG5OylXTqjOFqqg/viewform",
                            // 新夥伴自填資料表單(createNewMemberForm)→ 後台「新夥伴填寫表單」捷徑,
                            // 送出後自動進待認領區(需搭配 Worker 的 INTAKE_SECRET)
  ROSTER_SHEET_URL: "https://docs.google.com/spreadsheets/d/1OpHP1y6vuREhCFQFw7uWCQurl0k9xerisAvAI-RHY94/edit",
                            // 名冊鏡像試算表(createRosterSheet)→ 後台工具列與儀表板的「名冊試算表」捷徑。
                            // 單向鏡像:A1 的 IMPORTDATA 抓 roster.csv,發布後約一小時自動跟上;
                            // 在試算表裡改字不會回寫網站,下次重抓就蓋掉,要改資料一律回後台。
  UPDATE_FORM_URL: "",
                            // 夥伴資料更新表單(createMemberUpdateForm)→ 後台工具列「夥伴資料更新表單」捷徑、
                            // 缺資料清單的催收訊息。送出後進後台「夥伴資料更新(待審核)」,組長確認才上線。
  UPDATE_FORM_ENTRIES: {},
                            // 表單各題的 entry 編號(printMemberUpdateLinkConfig 會印出整段,直接貼上取代)。
                            // 有 member 才會出現「複製已帶好名字的更新連結」與催收訊息裡的逐人連結;
                            // 有 token 才會帶「連結代碼」(沒有也能用,只是舊連結再填一次時少一層保護)。

  /* ── 開站彈出廣告(popup-ad.js 讀這段)──────────────────────────────
     預設只顯示首頁抽卡按鈕。訪客自己開卡包，重新整理也不會蓋住名錄。
     • enabled:false 就完全不出現(也不會多下載任何東西)。
     • 換一檔新廣告時記得改 id,已經看過舊廣告的人才會再看到新的。
     • 網址加 ?ad 可強制顯示(檢查內容用);加 ?noad 可暫時關掉(例如會議投影)。 */
  POPUP_AD: {
    enabled: true,
    id: "pack-2026-12b",            // 廣告代號,換內容就換一個(看過的人才會再看到新的)
    autoOpen: false,                // 改成 true 才依 frequency 和 delayMs 自動開啟
    frequency: "always",            // "always" 每次進首頁都出現 / "daily" 每人每天一次 / "session" 每次開瀏覽器一次 / "once" 同一則廣告每人只看一次(換 id 才會再出現)
    startDate: "",                  // 檔期開始(YYYY-MM-DD),留空=立即
    endDate: "",                    // 檔期結束(含當天),留空=不限
    delayMs: 0,                     // 開站後幾毫秒才跳出;0 = 一打開就出現
    image: "",                      // 選填:圖片路徑或網址,例如 "images/ad.jpg"(建議寬 840px、jpg/webp、200KB 內)
    imageAlt: "",                   // 圖片的文字說明(給看不到圖的人)
    kicker: "幫分會牽個線",           // 標題上方的小標籤(選填)
    title: "你身邊有做這些的朋友嗎?",
    text: "雲榮鑽石分會還有 {count} 個專業別從缺,抽三張看看,認識的就傳給他!",
    /* 專業別來源:"groups" = 自動讀各產業小組的「招募項目」(和產業小組圖同一份資料),
       在後台改招募項目就會同步到廣告。也可改成手寫陣列 [{ title, items: [...] }]。 */
    categories: "groups",
    /* 版型:"draw" = 抽卡(每次翻出幾張從缺專業別,可「換一批」);刪掉這行 = 列出全部的清單版。 */
    mode: "draw",
    draw: {
      count: 3,                     // 一次抽幾張
      rareChance: 0.03,             // 彩蛋:每張卡有 3% 機率變成整張彩色的「稀有彩卡」(網址加 ?ad=rare 可強制看樣式)
      hintText: "✨ 每張 {pct}% 機會抽到稀有彩卡,多抽幾次吧!",   // 卡片下方的說明;{pct} 自動帶入機率
      packTitle: "專業卡包",          // 卡包上的大字
      knowText: "我認識!傳 LINE",
      againText: "換一批",
      // 按「我認識」時帶進 LINE 的訊息;{items} = 抽到的專業別,{url} = 網站網址 + shareLink
      shareText: "嗨!我在雲榮鑽石分會,我們正在找「{items}」的專業夥伴,我第一個就想到你!每週例會歡迎來參訪看看:{url}",
      shareLink: "visitor.html",
    },
    link: "visitor.html",           // 下方小連結(自己就是從缺專業的人用)
    linkText: "我自己就是 → 報名參訪",
  },

};
if (typeof module !== "undefined") module.exports = SITE;

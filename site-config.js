/* 站台共用設定 — 分會名稱與正式網址的單一來源。
   分會名稱原本散落在 index/groups/visitor/admin/spotlight 與 sharecard.js 各自寫死,
   改一次要追七個地方且容易漏——一律改讀這一份。
   瀏覽器由各 html 以 <script> 載入(全域 SITE),Node 工具直接 import。 */
const SITE = {
  ORG_NAME:  "雲榮鑽石分會",                                        // 分會名稱(所有頁面的品牌字樣)
  BRAND_SUB: "MEMBER DIRECTORY",                                    // 品牌英文副標(標示頁面性質,非分會名)
  SITE_BASE: "https://ivanzhong085.github.io/member-directory/",    // 發布後的正式網址(QR、og、vCard 都以此為準)
  /* Cloudflare Worker(發布中介)的網址。非機密:它只認密碼與 Origin,網址本身公開沒關係。
     visitor.html 的內嵌報名表單靠它把資料轉送到 Google 表單。 */
  RELAY_URL: "https://member-directory-relay.retetrhjj123.workers.dev",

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
     打開名錄首頁約 1 秒後跳出一個可關閉的視窗。改完這段推上去就生效,不用動程式。
     • enabled:false 就完全不出現(也不會多下載任何東西)。
     • 換一檔新廣告時記得改 id,已經看過舊廣告的人才會再看到新的。
     • 網址加 ?ad 可強制顯示(檢查內容用);加 ?noad 可暫時關掉(例如會議投影)。 */
  POPUP_AD: {
    enabled: true,
    id: "wanted-2026-12",           // 廣告代號,換內容就換一個(看過的人才會再看到新的)
    frequency: "daily",             // "daily" 每人每天一次 / "session" 每次開瀏覽器一次 / "once" 只出現一次
    startDate: "",                  // 檔期開始(YYYY-MM-DD),留空=立即
    endDate: "",                    // 檔期結束(含當天),留空=不限
    delayMs: 1200,                  // 開站後幾毫秒才跳出(讓名錄先顯示)
    image: "",                      // 選填:圖片路徑或網址,例如 "images/ad.jpg"(建議寬 840px、jpg/webp、200KB 內)
    imageAlt: "",                   // 圖片的文字說明(給看不到圖的人)
    kicker: "誠徵專業夥伴",           // 標題上方的小標籤(選填)
    title: "這些專業別,雲榮鑽石分會還在等你!",
    text: "以下專業別目前從缺。如果你或身邊的朋友正好從事這些行業,歡迎來例會參訪,一起交換引薦。",
    /* 選填:分類清單。有填就會變成寬版(電腦多欄、手機單欄可捲動),
       不想全列就刪掉某些項目或整個分類即可;整段刪掉就回到一般小視窗。 */
    categories: [
      { title: "一、餐飲與烘焙類", items: ["團膳/企業團膳服務", "中央廚房", "連鎖火鍋店", "早餐店", "麵店", "親子餐廳", "飯店", "特色咖啡廳", "甜點烘焙工作坊", "甜點設計師", "餐飲顧問"] },
      { title: "二、食品原料與檢測類", items: ["中藥材批發零售", "南北雜貨盤商(有冷凍食品)", "豆芽菜生產批發", "食品安全檢測", "國產牛肉生產批發"] },
      { title: "三、團購與通路類", items: ["團購業者", "冷凍食品團購業者", "通路業者", "連鎖品牌", "加盟品牌顧問"] },
      { title: "四、建築與空間管理類", items: ["營造公司", "建築師", "商業空間形象顧問", "物業管理服務", "駐廠清潔公司"] },
      { title: "五、行銷與企業服務類", items: ["禮贈品行銷公司", "電商廣告投放", "市場行銷服務", "系統整合商"] },
      { title: "六、運輸與旅遊類", items: ["冷鏈運輸配送", "遊覽車業者"] },
      { title: "七、時尚與美妝類", items: ["珍珠批發商", "彩妝師", "西服業者"] },
      { title: "八、長照服務類", items: ["日間照顧服務", "居家長照服務"] },
      { title: "九、畜牧技術類", items: ["水禽繁殖技術服務"] },
    ],
    link: "visitor.html",           // 點按鈕(或圖片)前往的網址;站外網址會開新分頁
    linkText: "我要報名參訪 →",
  },
};
if (typeof module !== "undefined") module.exports = SITE;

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

  /* ── 首頁開啟時的彈出式廣告 ───────────────────────────────────────────
     只出現在名錄首頁(index.html),不會出現在成員個人頁(m/)——Google 對「從搜尋結果
     點進來就被彈窗擋住」的頁面會降排名,個人頁是搜尋流量的入口,所以刻意不放。
     enabled 改 false 就整個關掉;image 填 images/ 底下的檔名或完整 https 網址,留空只顯示文字。
     同一位訪客關掉後,隔 showAgainHours 小時才會再出現(0 = 每次開啟都出現)。 */
  POPUP_AD: {
    enabled: true,
    image: "",
    title: "歡迎來雲榮鑽石分會參訪",
    text: "每週例會開放來賓參加,現場認識各行各業的專業夥伴,一起交換引薦。",
    ctaText: "我要報名參訪",
    ctaUrl: "visitor.html",
    delayMs: 1500,
    showAgainHours: 24,
  },
};
if (typeof module !== "undefined") module.exports = SITE;

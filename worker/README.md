# 發布中介服務部署教學（Cloudflare Worker）

這是「密碼登入編輯模式」背後真正保管 GitHub 權杖的地方。任何人打開編輯頁只會跟這個 Worker
交換「密碼」，GitHub 權杖本人永遠留在這裡、不會出現在瀏覽器裡。全程在 Cloudflare 網站上點一點，
**不需要安裝任何軟體、不需要 CLI**。大約 10 分鐘。

## 需要準備的東西

- 一個免費的 Cloudflare 帳號（https://dash.cloudflare.com 註冊即可，不用綁信用卡）。
- 你原本已經建立的 GitHub 權杖（fine-grained token，Contents: Read and write，只授權
  `member-directory` 這個 repo）。
- 一份**管理帳號密碼表**（給操作者日常登入用，跟 GitHub 權杖不同東西；可以開多組給不同的人）。
- 一組**自己產生的隨機亂碼**（給 Worker 當簽章密鑰用，設定完就不用再記得它）：
  隨手在鍵盤上亂打 **40 個以上**的英文數字混合字元即可，例如打一長串不重複的亂碼。
  ⚠️ 這組亂碼**不可以**抄自任何公開的地方（包括本說明檔的舊版本）、不可以跟別人共用、
  也不要存在任何會被推上 GitHub 的檔案裡——它只該存在 Cloudflare 的 Secret 欄位中。

## 步驟

### 1. 建立 Worker

1. 登入 https://dash.cloudflare.com
2. 左側選單 **Workers & Pages** → **Create** → **Create Worker**
3. 取個名字（例如 `member-directory-relay`），按 **Deploy**（先用預設的 Hello World 部署一次）

### 2. 貼上程式碼

1. 部署完成後按 **Edit code**（或「Configure Worker」→「Edit code」，介面偶爾會改版，找
   「編輯程式碼」相關的按鈕即可）
2. 把整個編輯區清空，貼上這個資料夾裡 **`publish-relay.js`** 的完整內容
3. 按右上角 **Deploy** / **Save and deploy**

### 3. 設定變數（最重要的一步）

到這個 Worker 的 **Settings → Variables and Secrets**：

**加密變數（Secret，選 Encrypt）：**

| 名稱 | 值 |
|---|---|
| `ADMIN_USERS` | 帳號密碼表（JSON，格式見下方「管理帳號」一節） |
| `SESSION_SECRET` | 你自己亂打的那組 40+ 字元亂碼（不可抄公開範例） |
| `GH_TOKEN` | 你的 GitHub fine-grained 權杖（`github_pat_...` 開頭） |

**一般變數（Plaintext 即可）：**

| 名稱 | 值 |
|---|---|
| `GH_OWNER` | `IvanZhong085` |
| `GH_REPO` | `member-directory` |
| `GH_BRANCH` | `main` |
| `GH_PATH` | `data.js` |
| `ALLOWED_ORIGIN` | `https://ivanzhong085.github.io` |
| `SITE_BASE`（選填，非機密） | 公開網站網址。沒設時用 `https://<GH_OWNER>.github.io/<GH_REPO>/`；網站用自訂網域或別的網址時才要設。 |

填完按 **Save and deploy**。

> ⚠️ `ALLOWED_ORIGIN` 一定要填，而且要跟公開網站的網址完全一致（含 `https://`、不要有結尾斜線）。
> 這一項沒填對，瀏覽器會擋下所有請求（安全機制正常運作，只是連不上，不是壞掉）。

### 3-1. 管理帳號（`ADMIN_USERS`）

後台是**帳號＋密碼**登入，分三種角色：

| 角色 | 看得到 | 能做 |
|---|---|---|
| **總管理員** `owner` | 全會 12 組 | 全部功能：連線設定、增刪分組、編輯任何人 |
| **組長** `leader` | **只有自己那一組** | 編輯本組成員與照片、改組長姓名與招募席位、匯出 CSV、下載備份、缺資料清單、發布 |
| **唯讀** `viewer` | 全會 12 組 | **只能看與匯出**：匯出 CSV、下載備份、缺資料清單、聚光燈產生器、產業小組表。改不了任何資料，也不能發布 |

組長**看不到也改不到**別組；組別代號與分組名稱為唯讀（代號是他自己的綁定鍵，改了會把自己鎖在外面）。

唯讀帳號適合給「需要拿資料做圖、做表，但不該改到名錄」的人共用。它連編輯表單都不會被渲染出來，待認領區也不顯示（認領＝在某一組建一張成員卡，是編輯行為）。

`ADMIN_USERS` 的值是一段 JSON，一個人一組。總管理員可以直接寫密碼字串，組長與唯讀要用物件指定角色：

```json
{
  "ivan": "總管理員的密碼",
  "主席": {"password":"密碼","role":"owner","note":"九長，編輯權限全開"},
  "a1": {"password":"密碼","role":"leader","group":"A1","note":"曾俊凱"},
  "a2": {"password":"密碼","role":"leader","group":"A2","note":"鍾宇軒"},
  "123": {"password":"密碼","role":"viewer","note":"通用後台，只能看與匯出"}
}
```

- `group` 要填 **`data.js` 裡該組的「組別代號」**（A1、B2、C…），不是組名。只有 `leader` 需要。
- `note` 是給你自己看的備註（記錄現任是誰），程式不會用到，換人時改這裡就好。
- 組長換人時：改該帳號的 `password` 與 `note` 即可，帳號本身不用動。
- **`role` 寫 `leader` 卻沒填合法 `group` 的帳號一律不生效**，不會變成隱形的總管理員。
- **`role` 只認得 `owner` / `leader` / `viewer` 三個字**（大小寫與前後空白會自動忽略）。打成別的字（例如 `readonly`、`editor`）那個帳號**整筆不生效**，登不進來——這是刻意的：寧可讓人發現登不進去，也不要讓一個本來要唯讀的帳號安靜地變成總管理員。
- `role` 留空或不寫 = `owner`（舊設定沿用得下去）。

- **要新增一個人**：在大括號裡加一組 `,"新帳號":"新密碼"` → Save and deploy。
- **要刪掉一個人**：把那一組整段刪掉（連同前面的逗號）→ Save and deploy。對方的登入會立刻失效。
- **要改某人密碼**：改冒號後面那串 → Save and deploy。

注意事項：

- **帳號不分大小寫**（`Ivan` 和 `ivan` 是同一人），**密碼分大小寫**。
- 帳號可以用中文，但不能有空白。
- 請分開建立帳號和強密碼。公開提交僅描述操作與組別，請另外維護受限的權限異動紀錄。
- 這是 JSON，所以**必須用半形的 `"` 和 `,`**。用全形引號或中文逗號會讓整份設定失效，屆時**所有人都登不進去**，登入畫面會顯示「還沒有設定任何帳號」提醒你回來檢查。
- 密碼裡若要用 `"` 或 `\`，前面要加一個反斜線（`\"`、`\\`）。建議直接避開這兩個字元。

> **從舊版單一密碼升級**：如果你原本設的是 `ADMIN_PASSWORD`，不改也還能用，帳號固定是 `admin`、密碼就是原本那組。改設 `ADMIN_USERS` 之後，`ADMIN_PASSWORD` 就會被忽略（可以刪掉）。

### 3-2. 權限的真實邊界（請務必讀完）

**權限是在 Worker 端擋的，不是靠介面藏按鈕。** 資料拆成 `data/<代號>.json` 之後，發布送出的是「哪幾個檔案」，Worker 逐檔檢查這個帳號有沒有資格寫：

| 角色 | 寫得了 | 擋在哪 |
|---|---|---|
| 總管理員 | 全會資料、各組照片，待審用專用操作 | 一般發布不得寫入待審索引 |
| 組長 | 本組資料、照片及共用待認領區的專用操作 | `canWriteDataFile()` 和組別比對 |
| 唯讀 | **什麼都寫不了** | `handlePublish()` 開頭的總開關，回 `read_only` |

唯讀那道刻意放在最前面，因為**照片（`images/`）不經過 `canWriteDataFile()`**——它走的是檔名白名單那條，不看角色。只擋 `data/` 的話，唯讀帳號仍然可以往 repo 塞圖片蓋掉別人的照片。這兩道不能互相取代。

編輯頁也會依角色隱藏按鈕、不渲染編輯表單，但那是**體驗，不是安全**：懂得使用開發者工具的人可以把按鈕叫回來。真正的界線只有一條——送不送得上去。

所以請這樣理解：

- ✅ 組長送別組的檔案會被伺服器擋下，改前端沒有用
- ✅ 唯讀帳號連一個位元組都寫不進去（含照片）
- ✅ 公開提交標明變更類別與組別，不帶登入帳號或申請人姓名。
- ✅ 出事可用 GitHub 的歷史紀錄還原
- ⚠️ 組長仍可寫**自己那一組的任何內容**——把組長帳號給誰，等同於信任那個人管好自己那組

> 密碼強度是另一回事。4 位數字只有一萬種組合；Worker 有「同一 IP 15 分鐘內錯 5 次就鎖」的保護，但換 IP 就能繞過節流。給的是編輯權限的帳號，建議至少 6 位以上、或混英數。

### 3-3. 版本落後偵測（多人同時編輯必備）

12 位組長各自的瀏覽器都握著**整份**草稿。如果 A 在 10:30 發布、B 的頁面是 10:05 開的，B 在 10:40 發布時送出的內容裡沒有 A 的修改——**A 的心血就被無聲蓋掉了**。

Worker 因此會比對「這份草稿是根據哪個版本改的」：不符就**擋下這次發布**並回報 `stale_base`。這與權限無關，是多人協作的正確性保護，總管理員與組長一體適用。

**一次發布 = 一個 commit。** 所有檔案（照片 + 分組檔 + 結構檔）先做成 blob、組成一棵 tree、建一個 commit，最後只更新一次 ref，而且是 fast-forward-only。**全成功或全失敗，不會有「前幾個檔已上線、卻回報沒上線」的半套狀態。** 別人在這中間推過東西，ref 更新會被拒，Worker 重讀重試（最多 4 次），仍失敗才回 `busy_retry_later`。

讀不到現行檔案時**擋下**而不是放行（`version_check_failed`）——放行等於同時關掉雜湊比對與樂觀鎖，一次網路抖動就足以讓舊草稿無聲蓋掉別人剛寫的內容。

沒有 baseHash 的路徑（使用者新增分組）採 **create-only**：檔案已存在就回 `already_exists`，不會靜默覆蓋另一個人剛建好的同代號分組。

組長發布時還會確認**自己的代號仍在 `_index.json` 裡**；總管理員改過代號之後，舊分頁的發布會被 `group_renamed` 擋下，而不是寫進一個沒有人會讀的孤兒檔。

### 3-4. 其他端點

以 `POST /ping` 的 `caps.pendingImageCheck` 核對照片質檢，以 `caps.pendingLatest` 核對重複申請處理。更新分會原 Apps Script 專案的程式即可，保留既有觸發器及屬性。

| 端點 | 用途 |
|---|---|
| `/intake` | 姓名、公司與專業別均完整且相同時，依表單原始時間保留最後一份完整稿。照片及新稿須先回讀驗證，再替換索引及清理舊稿。 |
| `/read` | 公開組檔由 GitHub 讀回。私有待審件只回傳給有權限且指定 `privatePending:true` 的編輯頁，顯示最新版及與第一版的差異。禁止把待審內容存到快取或草稿。 |
| `/claim` | 核對最新版、組別、本人同意及照片，在同一筆提交建立成員卡及移除對應的待審索引。提交完成才清理 R2。舊票號須先重讀並取得新版的確認。 |
| `/drop-pending` | 移除索引後清除私有資料。若儲存服務回報異常，請人工核對。 |
| `/pending-photo` | **待認領照片的授權預覽**。輸入 `pid` + 欄位（`image`／`card`／`product` + `index`），回傳圖片位元組本身（不是 JSON），標頭帶 `Cache-Control: private, no-store`。<br>刻意**不簽任何網址**：簽出去的 URL 就是一條公開連結，只是難猜而已，一旦被複製、被貼進聊天室就收不回來。改成每次預覽都當場驗 session。<br>R2 的 key 一律從 `data/_pending.json` 查出來，呼叫端指定的 key 完全無效 —— 否則任何登入者都能拿猜的 key 把整個 bucket 讀一遍，而 bucket 裡放的正是還沒被認領的人的名片。唯讀帳號一律 403。 |
| `/pending-audit` | 僅總管理員可唯讀盤點。照片統計之外，`extraRecords` 是私有記錄未被引用的數量，`null` 代表無法完整比對。收件中的物件也可能暫時尚未被引用，請勿自動刪除。 |
| `/member-update` | **夥伴資料更新表單的收件口**（Apps Script 用）。只認 `INTAKE_SECRET`，不接受登入；只寫 R2 的 `updates/req/`（照片在 `updates/img/<編號>/`），不寫任何 git 檔案。找人時讀的是**公開網站**（GitHub Pages），**不用 `GH_TOKEN`** —— 任何 Google 帳號都能填表，被灌單也不會吃光權杖額度、連累後台。同一筆回應或同一位同內容（含同一批照片）的重送只會建一筆。<br>**照片**（`update.photos`：形象照 1、名片 1、商品照最多 5）和新夥伴表單的格式相同（jpeg／png／webp，每張 ≤200KB）。任何一張不合格就整筆退回（`pending_image_too_large` 413、`invalid_pending_image` 400），不會靜默丟掉照片。 |
| `/member-updates` | 後台的待審核清單（只回摘要，不回內容）。組長只看到自己那組，唯讀帳號 403。 |
| `/member-update-get` | 讀一筆待審核的完整內容。組長只讀得到自己那組。照片只回張數、格式與大小，不回 R2 的位置。 |
| `/member-update-photo` | **待審核照片的授權預覽**（後台「更新後」那一欄）。輸入編號 + 欄位（`image`／`card`／`product` + `index`），回傳圖片位元組本身，標頭和 `/pending-photo` 相同（`private, no-store`）。R2 的位置一律從那一筆的內容查出來，呼叫端指定的無效。權限和 `/member-update-get` 一樣：唯讀帳號 403、組長只看得到自己那組。照片不在了（超過 90 天被清掉）回 `update_image_missing`。 |
| `/member-update-apply` | **套用夥伴更新的伺服器端交易**。逐欄比對審核者畫面上看到的值，和網站上現在的值不同就停下（`member_changed`），不會蓋掉別人剛改好的欄位；寫入後幾分鐘前台就會更新，不必再按發布。同一筆不會被寫兩次。<br>勾選的**照片**會先從 R2 取回並驗證（大小、內容雜湊），再和成員卡寫進**同一個 commit**（`images/<成員>_x_…`、`_card_`、`_p1_…`）；商品照可以「整組換成新的」或「加在原本後面」（最多 5 張）。照片已經不在 → `update_image_missing`，照片檔有問題 → `update_image_corrupt`，兩者都不會寫入任何東西。成功後請求與照片一起刪掉。 |
| `/member-update-drop` | 「不採用」與「已處理」：只刪掉那一筆待審核（連同它的照片），網站上的資料不動。和「套用」互斥，不會一邊套用、一邊被刪。 |
| `/member-update-drop-batch` | **只限總管理員**：被灌單時勾選多筆一次不採用（照片一起刪；列不出照片時只刪請求，照片留給 lifecycle 清）。 |
| `/recycle-put` | **最近刪除的夥伴（回收區）**：後台**發布成功之後**，把這次被刪掉的人（完整成員卡、原本在哪一組、排第幾位）各存一份到私有 R2 的 `recycle/`。一次最多 20 位；任何一筆格式不對就整批不存。組長只能存自己那一組，唯讀帳號 403。不產生 commit。 |
| `/recycle-list` | 儀表板「最近刪除的夥伴」的清單（只回姓名、組別、刪除時間、刪除者，不回成員卡內容），依刪除時間新到舊。組長只看到自己那組；組別顯示**現在的**代號，分組已經不在的標 `groupMissing`。 |
| `/recycle-restore` | **救回一位被刪的夥伴（伺服器端交易）**。用分組的內部 id 找到現在的代號（改過代號也救得回來），放回原本的位置（人數變少就放最後），成員卡原樣放回、不改 `updatedAt`，寫入後幾分鐘前台就會更新，不必再按發布。名錄上已經有同一位 → `already_present`（並清掉那一筆）；分組已經不在 → `group_missing`。組長只能救自己那組。回應逾時會回 `restore_uncertain`，再按一次是安全的：已經寫進去的話會得到 `already_present`，不會變成兩張卡。 |
| `/recycle-drop` | **只限總管理員**：永久刪除回收區的一筆（確定是刻意刪的、不想留）。 |

> 待審核與回收區的 R2 key 一律由 Worker 產生的編號推出，呼叫端送來的編號要先通過格式檢查才會組成 key —— 所以這幾支端點讀不到、也刪不到 `pending/` 底下的待認領照片，回收區的端點也碰不到 `updates/`。

### 4. 綁定「錯誤次數限制」用的儲存空間（KV）

還在同一個 Worker 的 Settings 頁：

1. 找到 **Bindings**（可能叫 KV Namespace Bindings）→ **Add binding**
2. **Variable name** 填：`RATE_LIMIT`
3. **KV namespace** 選「Create new」，取個名字（例如 `member-directory-rate-limit`），建立後選它
4. **Save and deploy**

（這一步是用來擋「密碼亂猜」的：同一個來源 15 分鐘內錯 5 次就會被暫時鎖住。）

#### 選配：訪客瀏覽計數（`VIEWS`）

前台名錄上的「瀏覽次數」需要**另一個獨立的 KV**，沒綁就不顯示，其餘功能完全不受影響。

1. 一樣在 **Bindings** → **Add binding**
2. **Variable name** 填：`VIEWS`
3. **KV namespace** 選「Create new」（例如 `member-directory-views`）
4. **Save and deploy**

`VIEWS` 只讀取既有計數的初值。新計數寫入私有 R2 的 `metrics/v1/`，同一計數器一秒內的重複瀏覽合併計算，因此是概略數字。沒有 R2 或未綁 `VIEWS` 時會略過，沒有快照時只略過個人計數。不可對整個桶設定自動到期。

可額外建立 Cloudflare 的 `VIEW_LIMITER` 速率限制繫結。這是選配，部署時請確認方案支援與實際配額。`RATE_LIMIT` 仍是登入與送件必要的 KV。

### 4-2. 私有 R2 儲存空間（必要）

申請文字及照片在核准前只可保存在受限的 Google 服務與私有 R2。待審文字在 `applicants/v1/`，照片在 `pending/`，公開 `_pending.json` 只留隨機編號。原始資料、公開版控和備份分開管理。

1. Cloudflare 左側 **R2 Object Storage** → **Create bucket**
2. 名稱填 `member-directory-pending-images`（可自訂，binding 才是關鍵）
3. **不要**開啟 Public Access／不要接自訂網域 —— 這個 bucket 必須是私有的
4. 回到 Worker → **Settings** → **Bindings** → **Add binding** → **R2 bucket**
5. **Variable name** 填 `PENDING_IMAGES`，bucket 選剛才建立的那個
6. **Save and deploy**

#### 設一條 lifecycle rule（建議，但請先讀完這一段）

7. 回到該 bucket → **Settings** → **Object lifecycle rules** → **Add rule**
8. Prefix 填 `pending/`，設定「**90 天後刪除**」

> ⚠ **bucket 現在也放 `updates/`**（夥伴資料更新的待審核）**與 `recycle/`**（最近刪除的夥伴）。**每一條規則都要指定 prefix**；空白 prefix 或套用整個 bucket 的規則，會把待審核的更新提早清掉。要讓沒人審的更新自動作廢，就另加一條 `updates/`、90 天。回收區也建議另加一條 `recycle/`、90 天：三個月都沒有人救回的，就當作是真的刪了（在那之前總管理員也可以在後台逐筆「永久刪除」）。

> 這條 `pending/` 規則按物件存放時間計算，不會分辨哪些照片仍在使用。若選用 90 天，到期仍待審的照片也會被清除。請先確認分會保存政策，勿直接套用至 `applicants/`。
>
> **「申請超過 90 天還沒被任何組長認領，照片就會被自動清掉。」**
>
> 之後認領那一筆會得到 `pending_image_missing`，組長必須明確確認才能在缺圖的情況下認領。文字資料不受影響。
>
> 天數請依分會的實際節奏決定。設太短會刪到還在等待處理的有效申請；設太長則孤兒會留久一點 —— 但孤兒現在**很少**：認領成功會刪、`/drop-pending` 刪申請也會刪，只有「Git commit 已成功、R2 還沒刪就中斷」這個很窄的窗口才會留下。
>
> **天數不必用猜的**：用總管理員身分打一次 `/pending-audit`，它會回報現在有幾個孤兒、佔多少空間、最舊的那個放了幾天。那是唯一能看見這件事的地方 —— lifecycle 規則本身不會告訴你它清掉了什麼。
>
> 若不希望有任何自動刪除，可以不設這條規則，改為定期人工檢查；代價是那個窄窗口留下的孤兒會一直佔空間。

> **沒綁 `PENDING_IMAGES` 會怎樣**：`/intake` 一律回 `pending_image_store_unavailable`（HTTP 503），表單那頭會收到明確的失敗訊息，資料仍完整留在 Google 表單的回應試算表裡，可以補送。
>
> **程式刻意不提供「退回把照片寫進 `_pending.json`」的備援** —— 那個退路正是要消滅的東西：一旦退回去，未認領者的名片又會進公開 repo，而且是在沒有人察覺的情況下。

#### 確認有沒有設定成功

部署後確認 `POST /ping` 的 `caps.privatePending`、`caps.accountSession` 都是 `true`。這只能確認程式功能和繫結，無法證明 R2 的對外存取已關閉。

`/ping` 要用 **POST** 打：Worker 只收 POST，用瀏覽器直接開網址會看到 `method_not_allowed`，那是正常的，不代表沒部署好。在終端機執行（Windows 請打 `curl.exe`：PowerShell 裡的 `curl` 是另一個指令；Worker 網址在 Worker 總覽頁，見下面第 5 步）：

```
curl -s -X POST https://你的Worker網址/ping
```

回應裡會有這幾項（還有其他欄位，不用管）：

```json
{ "ok": true, "caps": { "pendingImages": "r2-v1", "claim": true, "read": true, "atomic": true } }
```

如未啟用私有待審功能，先保持停止轉送，依 [版本更新與驗收](../docs/PRIVACY.md) 檢查儲存和權限。

### 5. 設定編輯頁的服務位置

從 Worker 主頁確認 HTTPS 網址，在 `site-config.js` 設定 `RELAY_URL`。若變更網域，須同步更新前台、後台的預先連線與內容安全政策，並更新 Google 指令碼屬性。後台「連線設定」僅供核對與測試。

## 安全設計的取捨（誠實說明）

- **密碼錯太多次會暫時鎖住**（15 分鐘內錯 5 次），且每次登入都刻意加了一點點延遲，讓大量嘗試密碼變得更慢、更不划算。
- 登入狀態預設保留在分頁，最長 30 分鐘。後端逐次核對帳號、角色、組別與目前密碼。登出會清除本機登入資料，但無法撤回外部已複製的登入資訊。必要時立即停用帳號並更新憑證。
- Worker 的**程式碼本身**（這個 `publish-relay.js`）沒有任何密碼或權杖，可以放心保留在公開的 repo 裡。真正的機密（密碼、GitHub 權杖、簽章密鑰）只存在 Cloudflare 後台的「Secret」欄位，且該頁面只有登入 Cloudflare 的管理員看得到。

## 升級與回復

見 [個資與發布檢查](../docs/PRIVACY.md)。先確認私有儲存，更新表單保護和 Worker 後再切換編輯頁。若需回復，暫停轉送並保留原始資料。禁止切回將待審內容寫進公開儲存庫的版本。

## 升級到「夥伴資料更新表單」

已上架的夥伴可以用 Google 表單選自己的名字、更新公司等文字資料；送出後先進 R2 的待審核區（`updates/`），組長在後台逐欄確認後才寫進網站。完整流程與逐步檢查表在主 README 的「**八、夥伴資料更新表單**」，這裡只列 Worker 這一端：

1. **R2 lifecycle**：bucket → Settings → Object lifecycle rules，確認每一條規則都有指定 Prefix（原本應該只有 `pending/` 那一條；建議再加一條 `updates/`、90 天）。**不可以有空白 prefix 或套用整個 bucket 的規則。**
2. **部署新版 `publish-relay.js`**。不需要新增 Secret，沿用原本的 `INTAKE_SECRET` 與 `PENDING_IMAGES`。
3. **打 `/ping` 確認**（要用 **POST**：在終端機執行 `curl -s -X POST https://你的Worker網址/ping`，Windows 請打 `curl.exe`。用瀏覽器直接開網址只會看到 `method_not_allowed`，那是正常的，不代表沒部署好）：
   - `caps.memberUpdate` 是 `true`（`false` 代表 `PENDING_IMAGES` 沒綁好，先回 4-2）；
   - `caps.memberUpdatePhotos` 是 `true`：這一版 Worker 收得下更新表單的照片。表單加了上傳題之後這一項一定要是 `true` —— 舊版 Worker 會把照片整個忽略（只傳照片的人被退件，照片和文字一起傳的人照片會不見）；
   - `memberUpdateSite` 等於公開網站的網址。不同的話（例如網站改用自訂網域），在 Worker 的一般變數加 `SITE_BASE`，值填網站網址。

   沒辦法用終端機的話，主 README「八」部署步驟第 5 步 `checkMemberUpdateForm` 的「Worker」那一行會核對同樣兩項；那一行不是 ✅ 就不要往下做第 6 步。

> **子請求預算**：Cloudflare 免費方案每次呼叫最多 50 個子請求，呼叫 R2、KV 也算。套用一筆更新最壞 50 個（每次只提交一次、最多 3 輪；照片越多輪數越少，7 張照片時組長 2 輪），收件帶 7 張照片最壞 18 個，批次不採用最壞 11 個，其他端點都在 10 個以內。
>
> 套用時如果 GitHub 回應逾時，Worker 會回 `apply_uncertain`（不確定有沒有寫進網站），而不是說「沒有寫入」。再按一次套用是安全的：已經寫進去的那一筆會被認出來，不會重複寫入。

## 升級到「最近刪除的夥伴」（回收區）

後台發布時刪掉的人，會在發布成功後各留一份到 R2 的 `recycle/`；儀表板的「🗑 最近刪除的夥伴」按「救回」就寫回網站。Worker 這一端：

1. **R2 lifecycle**：bucket → Settings → Object lifecycle rules，加一條 Prefix `recycle/`、90 天（建議，不設也能用，只是回收區會一直累積）。同樣**不可以有空白 prefix 的規則**。
2. **部署新版 `publish-relay.js`**。不需要新增任何變數或 Secret，沿用 `PENDING_IMAGES`。
3. **打 `/ping` 確認** `caps.recycle` 是 `true`（`false` 代表 `PENDING_IMAGES` 沒綁好，先回 4-2）。後台看到 `false` 就不會記、也不會顯示那一區。

> **子請求預算**：救回一位最壞約 40 個子請求（每次只提交一次、最多 3 輪，組長；總管理員 34），存進回收區最多 22 個（一次 20 位），清單最多 7 個，永久刪除 1 個，都在 Cloudflare 免費方案的 50 個以內。

## 之後要做的維護

- **換密碼／增刪帳號**：回 Worker 的 Settings 改 `ADMIN_USERS` 那段 JSON，Save and deploy 即可，
  不用動編輯頁那邊任何設定。
- **權杖過期或需要換一支**：把新的權杖貼到 `GH_TOKEN`，Save and deploy。
- **忘記密碼**：只有能登入 Cloudflare 的管理員能改 `ADMIN_USERS`——這是刻意設計，避免密碼
  被任何操作者自行更改。
- **免費額度**：Cloudflare Workers 與 Workers KV 都有夠用的免費額度，這個名錄網站的流量遠遠用不完，
  不會產生費用。

---

## 升級：發布時支援附件（照片實體檔）

2026/7 之後的 `publish-relay.js` 支援「附件」：編輯頁發布時，照片會存成 `images/` 實體圖檔（而不是內嵌在 data.js 裡）。成員的分享預覽頁 `m/` 則一律由 GitHub Action 在發布後 1–2 分鐘重建（唯一產生器是 `tools/build-member-pages.mjs`），不走 Worker。

**已經部署過舊版的話，升級只要一步：**

1. 到 Cloudflare 該 Worker → **Edit code** → 全選清空，貼上新版 `publish-relay.js` 完整內容 → **Deploy**。

不需要新增或修改任何變數／Secret。升級後把後台編輯頁重新整理一次，之後照常按「發布到網站」即可（照片較多時會自動分批上傳，按鈕上會顯示進度）。

安全性不變：附件只允許寫入 `images/` 一個資料夾、限定副檔名與大小，其他路徑一律拒絕。`m/` 分享頁一律由 GitHub Action 的 `build-member-pages.mjs` 重建，Worker 不接受寫入 `m/`（若開放瀏覽器寫 `.html`，同源下就能植入 JS 偷登入憑證，因此刻意不給這個能力）。

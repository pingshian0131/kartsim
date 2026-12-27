# KartSim macOS 單機版

在 Finder 雙擊專案下的 `dist/KartSim.app`。首次開啟時，輸入本機暱稱，選好車手並確認，就能進入計時練習。遊玩時不需要網路、帳號、Node.js、Docker 或任何遊戲伺服器。

| 操作 | 預設按鍵 |
| --- | --- |
| 開始練習 | F5，部分 Mac 鍵盤要按 Fn + F5 |
| 油門、煞車或倒車、轉向 | ↑、↓、←、→ |
| 甩尾、放氮氣 | Shift、Control |
| 小噴 | 按 C，或放開再按 ↑ |
| 復位、暫停 | R、Esc |
| 全螢幕、結束遊戲 | Control + Command + F、Command + Q |

綠色代表輕甩，側滑角達 2° 且持續足夠時間可獲短噴。黃色從 7° 開始，紅色從 24° 開始，甩得深可以集更多氮氣，但也會掉速。角度是車頭與移動方向的夾角。

長甩時持續按 ↑、彎道方向和 Shift，角度表滿格仍能持續甩尾。想修角就保持 Shift，短按反方向後轉回原方向。畫面顯示「修角」時可以反覆調整。進入甩尾後，離地不超過 0.12 秒且仍按著甩尾鍵，落地可接回，空中不集氣。

右彎雙噴先按住 ↑、→ 和 Shift。看到黃色「可斷位」後，把 → 換成 ← 約 0.1 秒，隨即放開 Shift 和方向鍵。車尾收回並顯示 C ×2 時，連按兩次 C。兩次小噴各保留 0.75 秒，不消耗氮氣。想連噴就收尾後再接新的一甩。C 已自訂為其他功能時，請用 ↑。

在計時練習畫面可選賽道、換車和調整設定。按下方「单人游戏」可開啟故事練習、駕駛技巧、單人方程式和本機回放。要回到練習畫面，選「计时赛」再選「练习计时赛」。開始選單可切換遊戲原有的簡中、英、韓三種語言。

單機模式不連線到原站或本機後端。多人、商店、帳號獎勵、駕照、線上排行榜和對決等服務停用。暱稱、裝備、設定、練習紀錄及回放由 App 的瀏覽器儲存空間保存，不與網頁版或伺服器同步。重建 App 時保留相同的應用程式名稱及 `kart://offline` 來源，才能繼續使用原本的資料。

## 從原始碼建置

需要 macOS、Xcode 命令列工具（含 Swift）、Node.js 22.12+（建議 24）、npm 和 Git LFS。第一次下載相依套件及資源時需要網路。在專案根目錄執行以下指令。

```sh
git lfs install --local
git lfs pull --include="mirror/**,client/assets/**"
npm --prefix client ci --ignore-scripts
npm --prefix macos ci --ignore-scripts
npm --prefix macos test
npm --prefix macos run build
open dist/KartSim.app
```

建置會逐一比對資源清單的大小與 SHA-256，將使用本機架構的 App 放在 `dist/KartSim.app`，並以本機 ad-hoc 方式簽名。這個版本沒有 Apple Developer ID 簽章或公證。Git 分支只收錄程式和建置檔。

App 直接讀取原專案中的 `mirror/`，不再複製一份約 4.5 GiB 的賽道和車輛資源。保留這個資料夾。若把 App 移到「應用程式」，依提示選取原本的 `mirror/` 即可。更新資源版本後，請重新建置配對的 App。

## 開發及驗證

`macos` 建置模式沿用 TypeScript 客戶端。Electron 透過受限的本機通訊協定讀取前端檔案及指定的資源類型，支援分段讀取，不開啟 HTTP 監聽埠。一般網頁建置仍使用原有的登入和連線流程。

```sh
npm --prefix client run typecheck
npm --prefix macos test
cd client
node --import ./src/physics/node-raw-test-hook.mjs --import tsx --test \
  src/resources/container-store.test.ts src/account/account-profile.test.ts \
  src/timeattack/ready-formula.test.ts src/timeattack/ready-story.test.ts \
  src/timeattack/ready-home.test.ts src/timeattack/ready-replays.test.ts \
  src/timeattack/replay-file.test.ts src/multiplayer/local-config.test.ts \
  src/ui/taskbar-localization.test.ts
```

上游完整差分測試另需未公開的 `recovered/` 原始檔。可用上列測試檢查公開版，並在實機確認新建車手、起跑、暫停、重開後載入紀錄，以及單人選單。

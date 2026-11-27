# 怎么去? — screen-reader check (M5 AC 15 · 2.0 AC 75) / 读屏检查

For the owner. About 20 minutes per phone: **TalkBack** (Android, Chrome) and **VoiceOver** (iPhone, Safari).
Use the installed app (home-screen icon). Fill the table at the end: **pass**, **problem** or a short **note**.
QA triages every problem like a gate bug (S1–S4). Do not write anyone's name, phone number or address in the notes.

给车主用。每部手机约 20 分钟：Android 用 **TalkBack**（Chrome），iPhone 用 **VoiceOver**（Safari）。
请从桌面图标打开已安装的应用。最后在表格里写：**通过**、**有问题** 或简短 **备注**。不要写任何人的名字、电话或地址。

## Turn it on / 打开读屏
- Android: Settings → Accessibility → TalkBack → On. Swipe right = next item, double-tap = press.
  安卓：设置 → 无障碍 → TalkBack → 打开。向右滑 = 下一项，点两下 = 按。
- iPhone: Settings → Accessibility → VoiceOver → On. Swipe right = next item, double-tap = press.
  iPhone：设置 → 辅助功能 → 旁白 → 打开。向右滑 = 下一项，点两下 = 按。
- Set the app to 中文 first (Settings → 语言). Repeat steps 2 and 4 once in English at the end.
  先把应用设成中文。最后用英文再做一次第 2 和第 4 步。

## Steps / 步骤
1. **Home (2.0).** Swipe through every item. The big voice button reads "说出要去的地方", then "打字找地方", 回家 and your saved places, 帮忙 — each a clear name, never just "button", never English in Chinese mode.
   **首页（2.0）。** 一项一项滑过去：大按钮读“说出要去的地方”，然后“打字找地方”、回家、常去的地方、帮忙。每个都要读出清楚的名字，不能只读“按钮”，中文模式里不能读英文。
2. **Search → 是这里吗？ → route.** 打字找地方, type "医院", pick the first row. The "是这里吗？" card reads as one sentence (place + area). Press 是, then on Route options the 就走这条 button reads its minutes and arrival time.
   **搜索 → 是这里吗？ → 路线。** 按“打字找地方”，打“医院”，选第一行。“是这里吗？”卡片要读成一句话（地名 + 地区）。按“是”，路线页的“就走这条”要读出几分钟、大约几点到。
3. **Headings.** On each screen, use the headings rotor (iPhone) or headings navigation (Android): the screen title comes first.
   **标题。** 每个页面用“标题”导航：第一个是页面标题。
4. **Start the trip.** Press 就走这条. The 第 1 步 card and its sign card read as sentences (bus number, where to wait). Press 下一步: the new step is read **once**. Listen 30 s: the stops countdown is **not** read every few seconds (only at 3, 2, 1 and "now").
   **开始行程。** 按“就走这条”。“第 1 步”卡片和站牌卡要读成句子（几号车、在哪里等）。按“下一步”：新的一步只读**一次**。听 30 秒：剩几站**不会**每几秒读一次（只在 3、2、1 站和“现在下车”时读）。
5. **Get-off alert.** Open the app with `?demo=1` → 就走这条 and let the demo run until "下一站下车", then "到站了，请下车". Each alert is read **at once**, even in the middle of another sentence.
   **下车提醒。** 用 `?demo=1` 打开 → 就走这条，让示范跑到“下一站下车”和“到站了，请下车”。提醒要**马上**读出来，就算正在读别的句子。
6. **Help.** Open 帮忙: 打给家人, 给司机看, 我在哪里 read clearly. Close it: you are back on the 帮忙 button. Open 给司机看 (full screen), close it: back where you were.
   **帮忙。** 打开“帮忙”：打给家人、给司机看、我在哪里都要读清楚。关掉：回到“帮忙”按钮上。打开“给司机看”（全屏），关掉：回到原来的位置。
7. **Back (Android only).** Use the back gesture on every screen: it goes back one step, never out of the app from inside a trip.
   **返回（只限安卓）。** 每个页面用返回手势：只退一步，行程中不会直接退出应用。
8. **Settings pages.** Settings → 隐私说明: headings read in order; the battery saver choices say which one is selected; the update bar (if shown) says "有新版本，按一下更新".
   **设置页面。** 设置 → 隐私说明：标题按顺序读；省电模式的选项读出哪一个选中；更新条（如果有）读“有新版本，按一下更新”。
9. Turn the screen reader off. Note the time it took and anything confusing.
   关掉读屏。记下用了多久，和觉得不清楚的地方。

## Results / 结果

| # | Step | TalkBack (Android) | VoiceOver (iPhone) | Note |
|---|---|---|---|---|
| 1 | Home names | | | |
| 2 | Search → 是这里吗？ → 就走这条 | | | |
| 3 | Headings | | | |
| 4 | Trip: read once, no countdown chatter | | | |
| 5 | Get-off alert at once | | | |
| 6 | Help / driver card focus returns | | | |
| 7 | Back gesture | — | | |
| 8 | Privacy, battery saver, update bar | | | |
| 9 | Time taken, confusing parts | | | |

Phone model and OS version (no serial numbers): ______ · App version (Settings → 关于): ______ · Date: ______

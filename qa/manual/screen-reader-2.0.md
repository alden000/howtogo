# 怎么去? 2.0 "Calm and big": screen-reader check (M7 AC 75) / 读屏检查

For the owner. This replaces `screen-reader.md` (the 1.x flow) for 2.0. It takes about 25 minutes per phone:
- **TalkBack** on Android, in Chrome;
- **VoiceOver** on iPhone, in Safari.

Open the installed app from its home-screen icon. Use **demo mode** for the trip: open the app with `?demo=1` added to the address, on the preview, so no real travel is needed. Fill in the table at the end with **pass**, **problem** or a short **note**. QA triages every problem like a gate bug (S1–S4).

Do not write anyone's name, phone number or address in the notes.

给车主用。本文件替换 1.x 的 `screen-reader.md`。每部手机约 25 分钟：
- Android 用 **TalkBack**（Chrome）；
- iPhone 用 **VoiceOver**（Safari）。

请从桌面图标打开已安装的应用。行程部分用**演示模式**：在预览网址后面加 `?demo=1`，不用真的出门。最后在表格里写：**通过**、**有问题** 或简短 **备注**。不要写任何人的名字、电话或地址。

## Before you start / 开始前
- **Android:** Settings → Accessibility → TalkBack → On. Swipe right = next item, double-tap = press.
  **安卓：** 设置 → 无障碍 → TalkBack → 打开。向右滑 = 下一项，点两下 = 按。
- **iPhone:** Settings → Accessibility → VoiceOver → On. Swipe right = next item, double-tap = press.
  **iPhone：** 设置 → 辅助功能 → 旁白 → 打开。向右滑 = 下一项，点两下 = 按。
- In the app, set 设置 → 语言 → **中文** and 设置 → 字的大小 → **标准**. At the end, repeat steps 1, 5 and 9 once in **English** and once at **最大 (200 %)**.
  在应用里设成**中文**、字**标准**大小。最后用**英文**和**最大字**各再做一次第 1、5、9 步。
- Have one family contact saved (设置 → 家人), so the Help and arrival steps show a name.
  先存一个家人（设置 → 家人），帮忙和到达的步骤才会显示名字。

## Steps / 步骤
1. **Home (H1).** Swipe through every item from the top.
   - The big voice button says **"说出要去的地方"**, then "按钮" (not "按这里" alone).
   - 帮忙 says it is a button. 回家 and each saved place read their name.
   - No item is read as just "button" or an icon name. No English in Chinese mode.
   - The greeting is read once.
   **首页。** 从上往下一项一项滑。大按钮读“说出要去的地方，按钮”。帮忙、回家、常去的地方都读出名字。不能只读“按钮”或图标名，中文模式里不能读英文。问候语只读一次。
2. **Voice search (H2-voice).** Double-tap the voice button and say "陈笃生医院".
   - While listening, the screen is announced as listening, and 停 is reachable.
   - After the answer, focus lands on the answer card. It reads the place name and 是这里吗.
   - 是 / 不是 / 看更多 each read as buttons.
   **说话搜索。** 点两下大按钮，说“陈笃生医院”。听的时候会读“在听”，“停”按得到。结果出来后，焦点在答案卡上，读出地名和“是这里吗”；“是 / 不是 / 看更多”都读成按钮。
3. **Typed search (H2-list).** Go back, open 打字, type "tan tock".
   - The results count is read once (polite, not interrupting typing).
   - Each row reads its name and address as one item.
   **打字搜索。** 返回，按“打字”，输入 tan tock。结果数量读一次，不打断打字。每一行读成一项：名字 + 地址。
4. **Route options (H3).** Pick the first result.
   - The title reads **去 陈笃生医院**.
   - The route card reads the duration, the arrival time and the reason, then the steps as sentences ("走 5 分钟", "坐 139 号巴士，4 站").
   - It does not read single letters or a lone "分钟".
   - 就走这条 is a button. 看看别的路 is a button.
   **路线。** 选第一个结果。标题读“去 陈笃生医院”。卡片读出要多久、几点到、为什么推荐，再把每一步读成句子。不能读出单个字母或单独的“分钟”。“就走这条”“看看别的路”都是按钮。
5. **Guidance (H5).** Press 就走这条.
   - Focus moves to the step heading. It reads the step ("第 1 步，共 4 步" and the instruction).
   - Press 下一步: the **new step is announced once** (polite). Silence after 下一步 is a problem: note it as QA-85.
   - 再说一遍 is the first big button after the card. The sign card reads like a sentence ("牌子上写着：…"), not as separate letters.
   - The map is not read at all while it is closed.
   **跟着走。** 按“就走这条”。焦点到步骤标题，读出“第 1 步，共 4 步”和要做什么。按“下一步”：**新的一步要读一次**；按了没声音就记成问题（QA-85）。“再说一遍”是卡片后的第一个大按钮。站牌读成一句话，不是一个个字母。地图关着时完全不读。
6. **Get off (H6, H6b).** In demo mode, use the demo controls (get off) or wait for the simulated ride.
   - **下一站下车** is announced right away, even while you are on another item (assertive), and only once.
   - 知道了 is reachable without scrolling far.
   - Then 到站了，请下车 is announced the same way.
   **下车。** 演示模式里用演示按钮（下车）或等模拟行程。“下一站下车”要马上读出来（就算焦点在别处），只读一次。“知道了”很快能找到。然后“到站了，请下车”也一样。
7. **Arrival (H12).** Let the demo arrive.
   - The screen reads 到了！, the place, 你做得很好.
   - **告诉{家人}我到了** reads as one button with the whole name, not cut off. 完成 is a button.
   **到了。** 读“到了！”、地名、“你做得很好”。“告诉某某我到了”读成一个完整的按钮。“完成”是按钮。
8. **Help (H9 → H10).** From Home, press 帮忙.
   - Focus moves into the sheet, and its title is read.
   - The order is: call the family member first, ..., **995 last**. 995 says what it is for.
   - 给司机看地址 opens the driver card. It reads the address and the postal code as numbers ("3 0 8 4 3 3").
   - Back (swipe back, or the 关 button) returns focus to 帮忙.
   **帮忙。** 首页按“帮忙”。焦点进到面板，读出标题。顺序：先打给家人……995 在最后，并说明用途。“给司机看地址”打开司机卡，地址和邮区号读成一个个数字。返回后焦点回到“帮忙”。
9. **Settings (S).** Open 设置.
   - Each row reads its name and current value ("字的大小，标准").
   - Switches say on/off.
   - In 字的大小, choosing 最大 is announced, and the page stays readable without sideways swiping.
   **设置。** 每一行读出名字和现在的选择。开关读“开 / 关”。在“字的大小”选“最大”会读出来，页面不用左右滑。
10. **What's new and pages.** 设置 → 关于 → 新的样子 (What's new 2.0): the sheet title is read, and 知道了 closes it. Also open 隐私 (Privacy): headings are read as headings.
    **新的样子和页面。** 关于 → 新的样子：读出标题，“知道了”可以关掉。打开“隐私”：标题读成标题。
11. **Family page (viewer).** On a second phone, open a shared link from step 5 (家人 → 发送).
    - The status sentence is the first heading.
    - Updates (on the bus, arrived) are announced politely.
    - 打电话 is a button with the name.
    **家人看的页面。** 用第二部手机打开分享的链接。第一行标题是状态句子；有更新（上车了、到了）会读出来；“打电话”是按钮并读出名字。

## Results / 结果

| # | Step | TalkBack | VoiceOver | Note |
|---|---|---|---|---|
| 1 | Home | | | |
| 2 | Voice search | | | |
| 3 | Typed search | | | |
| 4 | Route options | | | |
| 5 | Guidance (step announced once) | | | |
| 6 | Get off next / now | | | |
| 7 | Arrival | | | |
| 8 | Help, driver card | | | |
| 9 | Settings | | | |
| 10 | What's new, Privacy | | | |
| 11 | Family page | | | |
| E | English: steps 1, 5, 9 | | | |
| B | 200 %: steps 1, 5, 9 | | | |

## Automated counterparts / 自动检查（参考）
The gate already checks the following with axe and Playwright:
- names, roles and contrast (AC 70, 72);
- one assertive region and polite step changes (v20 `foundation-a11y`, AC 72);
- focus moving into sheets and back to their trigger.

This script covers what a robot cannot hear:
- the reading order;
- Chinese pronunciation of mixed text;
- whether an announcement is spoken once, at the right moment.

## Deploy smoke: `/api/stops` expectation (M7 AC 80, Should) / 上线检查
This belongs to the Dev half of QA-91. It is listed here so that the owner's post-deploy check knows the expected answer.
- `GET /api/stops?codes=52009,50111` (Toa Payoh Int and Tan Tock Seng Hosp, both in the fixture and the LTA index) returns **200 JSON** `{ asOf, stops }`:
  - `asOf` is `YYYY-MM-DD` (or `null` before the first index build);
  - `stops` is an array of `{ code, name, road?, services? }`, with at most the 2 asked codes and no other fields;
  - in production (`fixtureMode: false`) both codes are present, `asOf` is no older than 8 days, and `Cache-Control` is `private, max-age=86400` (`max-age=300` while there is no index);
  - in fixture mode: `X-Fixture: 1` and `no-store`.
- Bad input (`codes=abc`, or more than the per-request maximum) returns **400** `invalid_codes`, never a 500.
- The response holds no token, no key and no upstream URL.
- `smoke:deploy` does not check this yet: it is open for the Dev. Until it does, the owner or QA runs the GET once after a deploy and records the result in the release notes.

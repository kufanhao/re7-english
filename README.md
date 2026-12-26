# 锚点英语 · Anchor English

[打开游戏库](https://kufanhao.github.io/re7-english/)

从游戏画面找到英文对白，把需要的表达记进生词本。回译时先看中文情节，试着用英语讲出来，再看提示和参考译文，按每个词的回忆情况安排复习。

## 按场景查对白

| 系列入口 | 作品和剧情内容 |
| --- | --- |
| [生化危机](https://kufanhao.github.io/re7-english/#resources/re7) | 7、2 重制版、3 重制版、村庄、4 重制版、安魂曲。剧情扩展和补充档案放在对应游戏下 |
| [神秘海域](https://kufanhao.github.io/re7-english/#resources/uc4) | 4 盗贼末路、失落的遗产 |
| [最后生还者](https://kufanhao.github.io/re7-english/#resources/tlou1) | 第一部、遗落（Left Behind）、第二部 |

1. 进入系列，用「切换作品」选游戏。打开「对白与词卡」，按章节浏览，或搜人物、场景、英文和中文释义。想跨章节查找时，选择「全部章节」。
2. 点击场景标题，在新标签页打开对应的英文资料。若浏览器没有定位到原句，可按 ⌘ F 或 Ctrl F 搜绿色英文词。剧本由玩家整理，版本和路线可能影响对白。游戏内文件和分章视频也可辅助核对。
3. 点「记词」带入单词、音标、释义和场景，确认后再保存。美式朗读需要本机安装英语（美国）语音。
4. 选择「添加情节」可给当前作品建立一段回译，目标词会进入生词本。首页也可以添加个人游戏。

场景索引只收录定位线索。英文全文、文件与视频保留在来源网站。《遗落》第 4、6 章使用[顽皮狗官方访谈中的对白节选](https://www.naughtydog.com/podcasts/thelastofus/en/ep-03)，其余章节提供英文攻略和分章视频。《幽灵生还者》使用[剧情文件转写](https://gamefaqs.gamespot.com/ps4/179835-resident-evil-2/faqs/76889/ghost-survivors)。

## 数据和隐私

网站不设登录或同步服务。公共场景索引不会自动生成个人词卡。个人游戏、词卡、笔记、草稿和进度保存在当前浏览器的 localStorage。共用浏览器配置的人能看到同一份资料。点击外部链接才会打开第三方网站，词典会收到查询词。

更换设备或清除网站数据前，请先「导出备份」。备份包含个人学习内容，请妥善保存。首页的「导入资料」兼容原版词卡数组、第 2 版和第 3 版备份。已导入的《生化危机 7》个人索引优先使用。已移出目录的游戏不再出现在首页和回译队列，旧词卡、笔记和记录仍可备份。

## 本地使用与发布

下载代码并保留目录结构，打开 `index.html`。本地文件与在线版的浏览器存储相互独立，部分浏览器会限制本地文件存储。

只发布 Git 中跟踪的静态文件。请勿将含私人资料的工作目录直接作为服务器根目录。项目忽略 `private/` 和 JSON 备份。发布前请核对文件列表。

`catalog.js` 维护系列、作品和外部来源。`dialogues.js` 存放各作的章节及场景线索。作品 ID 和章节顺序用于关联本机进度。更新时必须保留已有 ID 和索引顺序。

## 素材来源

封面和横幅使用 Steam 宣传图，相关权利归各自权利人所有。本项目为非官方学习工具。

- 生化危机系列的 [7](https://store.steampowered.com/app/418370/)、[2 重制版](https://store.steampowered.com/app/883710/)、[3 重制版](https://store.steampowered.com/app/952060/)、[村庄](https://store.steampowered.com/app/1196590/)、[4 重制版](https://store.steampowered.com/app/2050650/)和[安魂曲](https://store.steampowered.com/app/3764200/)。
- [神秘海域 盗贼传奇合辑](https://store.steampowered.com/app/1659420/)、[最后生还者 第一部](https://store.steampowered.com/app/1888930/)和[第二部](https://store.steampowered.com/app/2531310/)。

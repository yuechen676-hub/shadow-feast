# 吞影 Shadow Feast

![吞影 Shadow Feast 封面](public/cover.jpg)

**在线试玩：<https://yuechen676-hub.github.io/shadow-feast/>**（电脑浏览器，推荐 Chrome / Edge）

法师的魔法实验出了岔子，在卧室里诞生了一团奇怪的影子——就是你。
吞噬家具的投影慢慢长大，躲开阳光与法师的手电，最后在永夜里从背后吞掉法师的影子。

## 操作

| 按键 | 作用 |
|---|---|
| WASD / 方向键 | 移动 |
| 按住鼠标左键 | 吸收附近的影子 |
| E | 在开关旁开 / 关灯（Lv.2 以后） |
| Esc | 暂停 |
| M | 静音 |

## 玩法要点

- **影子就是食物**：家具投下的影子随太阳移动；画面上看到的影子，就是能吃的范围。
- **成长值就是血量**：30 升到 Lv.2，100 升到 Lv.3；站在亮处会慢慢消散，阳光亮斑和手电掉得更快，掉到阈值以下会降级。
- **关灯是一场赌博**：黑暗中什么都能吃，但法师会拿着手电高速搜捕，被照到就会被抓。
- **终局**：成长到 Lv.3 后房间陷入永夜，绕到法师背后吞掉他的影子即可获胜。

## 技术

- Three.js + TypeScript + Vite，纯前端静态网页
- 固定步长的纯逻辑模拟层，投影多边形同时用于画面与判定（不读 GPU 阴影贴图）
- 守卫状态机、A* 寻路、射线视野
- 音效全部用 Web Audio 实时合成，没有音频文件

```bash
npm install
npm run dev        # 本地开发 http://localhost:5173
npm run build      # 正式构建到 dist/
npm run test:sim   # 无界面逻辑测试
```

## 素材

3D 模型全部来自 **KayKit**（作者 Kay Lousberg，CC0 公共领域，<https://kaylousberg.com>）：
Furniture Bits、Restaurant Bits、Halloween Bits、Dungeon Remastered、Character Pack Adventures。
各包原始授权文件位于 `public/models/kaykit/*/LICENSE.txt`。
使用时只做了缩放、旋转、隐藏部分网格，以及删除法师模型中未使用的动画。

## 开发方式

本项目由作者负责创意、规则取舍、美术方向和试玩判断，使用 AI 编程助手（Claude Code）协助实现代码、调试与测试。

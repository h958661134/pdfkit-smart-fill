# PDFKit 智能填表实验室 · C++17 通用导入版

**v0.9.2**　[18 项填表能力](../02-预研文档/PDFKit智能填表能力与模型分工.xlsx)

可自动带入姓名、电话等资料，保存前由用户核对。扫描件需手动画框。能识别部分合并格，用户自行导入的文件暂不支持合并、拆分单元格。

Excel 的 D–H 列按用户场景说明能做什么、做不到什么、样张实测结果、待验证问题和补齐缺口的可行性。点列上方的「+」可展开 I–L 列的模型分工和 M–Q 列的原始技术条件与测试方法。

**v0.9.1**　[11 步详细解析演示](http://127.0.0.1:18766/parse-flow.html)　[逐步接口与验证记录](../02-预研文档/v0.9.1详细解析流程.md)　[18 项量化能力表](../02-预研文档/PDFKit智能填表能力与模型分工.xlsx)

以合成样张第 1 页为例，105 个字形归并成 35 段文字，26 条描边线段还原出 50 个逻辑格。结合标签、角色和保护规则后得到 33 个字段和 6 个保护目标。点开节点 05、06 和 10，可查看填写框怎么算、为什么弃填、保存前怎么复核。

**v0.9.0**　[数据结构抽取演示](http://127.0.0.1:18766/extract.html)　[讲解与数据边界](../02-预研文档/v0.9.0数据结构抽取.md)

从「中文姓名」的单字框逐步看到文字片段、逻辑格、人员列和资料键。也可以在工作台选中任意原件的候选字段后点击「数据结构抽取」。模型页只展示独立的 T02 合成请求。

**v0.8.1**　[处理流程](http://127.0.0.1:18766/import.html#flow)　[离线流程图](flow.svg)　[填表能力与模型分工](../02-预研文档/PDFKit智能填表能力与模型分工.xlsx)

点击工作台顶部「处理流程」查看本页的原生控件、静态位置、逻辑格和保护区数量。切换页面或填写后再次打开，核对本页计数与整份副本的结果。

**v0.8.0**　[无框基础资料](http://127.0.0.1:18766/import.html#demo8) · [填写区域计算与接口](../02-预研文档/v0.8.0填写区域与验证.md) · [模型 JSON](../03-内网GLM交接/模型JSON格式与加工说明.md) · 　[分类与结构演示](http://127.0.0.1:18766/import.html#demo7) · [会务演示](http://127.0.0.1:18766/import.html#tour) · [能力清单](http://127.0.0.1:18766/brief.html) · [70 项能力与限制](../02-预研文档/识别与编辑能力总表.md) · [C++ 探测接口与性能](../02-预研文档/AcroForm快速探测.md) · [版本差异](../CHANGELOG.md)

**自选文件**　启动后打开 [导入工作台](http://127.0.0.1:18766/import.html) 或从样张库左下角进入。拖入 PDF → 查看识别依据 → 填写资料 → 自动填写本页 → 手动补填 → 生成并验证 → 保存 PDF。详见 [自选文件能力表](../02-预研文档/自选PDF识别与编辑.md)。

[结论与目录](../00-结论与目录.md) · [本轮 C++ 实现与验收](../02-预研文档/03-研发记录/C++实现与验收.md) · [模型组需求与提示词](../02-预研文档/03-研发记录/模型组需求与提示词.md)

## 启动

在 Windows x64 解压完整工程，双击 [start.cmd](start.cmd)。本机使用 Node.js 24 和预编译的 [pdfkit.exe](native/pdfkit.exe)。无需 npm install 或模型服务。仅监听 127.0.0.1:18766。旧页面请刷新。退出前先下载需要的副本。

| 入口 | 建议操作 |
|---|---|
| [无框基础资料](http://127.0.0.1:18766/import.html#demo8) | 六页普通 PDF，点选「区域怎么算」查看定位、接口与保护，再自动填写、复核副本。 |
| [v0.7.0 合成演示](http://127.0.0.1:18766/import.html#demo7) | 点「选样张」里的「分类与结构」。七页合成样例：成员表（简体 / 繁體 / 细填色线）、资产表 9×5、地址分栏与亲属区、声明列与签署列、方框字形分组与确认打勾、混合页。右侧新增「文件分类」「解析依据」「能力分工」三张卡。详见 [v0.7.0 开发验证](../02-预研文档/v0.7.0开发验证.md) |
| [三页会务演示](http://127.0.0.1:18766/import.html#tour) | 默认入口。一键填写三页 → 生成并验证副本 → 前后对照 → 保存 PDF。第二页含 6 项本机信息。点「选样张」可按场景切换，详见[操作与复测](../02-预研文档/v0.6.0演示与验证.md) |
| [v0.5.0 合成演示](http://127.0.0.1:18766/import.html#demo5) | 点「选样张」里的「限制与结构」。八页合成样例：限制来源与整页/域锁定、批注读取状态、扫描页白纸与印章冲突、左右分栏角色证据、逻辑表导出与损坏表、中文原生域字体外观证据，以及 PDFium / C++ 自研 / 模型分工卡。详见 [v0.5.0 开发验证](../02-预研文档/v0.5.0开发验证.md) |
| [v0.4.0 合成演示](http://127.0.0.1:18766/import.html#demo4) | 点「选样张」里的「原生属性与版面」。一份四页合成样例：按钮动作与带动作复选框、必填与多行校验、图文与扫描页分区图层、拖动和缩放手动补填框。详见 [v0.4.0 开发验证](../02-预研文档/v0.4.0开发验证.md) |
| [v0.3.0 合成演示](http://127.0.0.1:18766/import.html#demo) | 点「选样张」里的「控件与样式」。逐项确认复选框、下拉框、已有文本值，并试多行换行、本机图片和单格样式。详见 [v0.3.0 开发验证](../02-预研文档/v0.3.0开发验证.md) |
| [快速判断](http://127.0.0.1:18766/import.html) | 点「仅探测 AcroForm」选择文件，单独读取控件。正常打开可看本页、全文及首候选页 |
| [样张库](http://127.0.0.1:18766/) | 选样张 → 识别区域 → 展开实现过程 → 一键填写 → 前后对照 → 保存副本 |
| [并列登记](http://127.0.0.1:18766/#employee/process) | 对照姓名、年龄、编号与审批区，取消勾选部分资料再填。切换前请保存 |
| [双页明细](http://127.0.0.1:18766/#continuation/process) | 查看第 2 页数量和单价换列，生成后分别查看两页 |
| [待模型判断](http://127.0.0.1:18766/#markers/process) | 展开“查看接口与实现文件”，导出当前样张的去值评估项。只生成 JSON，不发出请求 |
| [工作台](http://127.0.0.1:18766/work.html) | 查看内置样张或点击打开本地 PDF 进入通用导入。自选文件上限 50 MiB，可多页。签名、加密、旋转等情况可能仅预览或无法打开 |
| [网格编辑](http://127.0.0.1:18766/lab.html) | 在固定模板修改对齐、颜色、字号、模拟粗斜体和下划线，调整行数或首行横向合并、拆分 |

## 工程分工

| 文件 | 用途 |
|---|---|
| [native/pdfkit.h](native/pdfkit.h) · [main.cpp](native/main.cpp) | C++ 入口、PDFium 加载、文档生命周期、位图渲染及命令行。输入为一行 JSON 加 PDF 原始字节，输出为 JSON |
| [probe.inc](native/probe.inc) · [widget.inc](native/widget.inc) · [import.inc](native/import.inc) | 轻量探测、控件判据、自选页识别与提交校验 |
| [extract.inc](native/extract.inc) · [layout.inc](native/layout.inc) | 文字、图形、控件、网格、并列配对、跨页记录与保护检查 |
| [process.inc](native/process.inc) · [write.inc](native/write.inc) · [font.inc](native/font.inc) | 预检、控件交互、文字排版、指定字体子集、另存、逐格重读和像素检查 |
| [handoff.inc](native/handoff.inc) · [model-gaps.json](native/model-gaps.json) | 六份合成样张的待评估证据。无真实模型调用 |
| [server.cjs](server.cjs) · [sources.js](sources.js) | 本机服务、样张路由、摘要和示例记录，用户选资料与浏览器展示。内网 SDK 不需要 Node 服务 |
| [导入实现](native/import.inc) · [界面](import.js) · [导入测试](native/import-test.cjs) | 导入与样张分开，按页面证据识别，草稿仅在本机。详见 [回归记录](native/import-results.json) |
| [测试](native/test.cjs) · [最近验收](native/verification.json) | 测试才读取预期表。浏览器逐项演示记录与 CLI 回归分开统计 |
| [choice.inc](native/choice.inc) · [controls.inc](native/controls.inc) · [wrap.inc](native/wrap.inc) · [picture.inc](native/picture.inc) | v0.3.0：复选框与下拉框读取写回、显式确认控件、多行换行与单格样式、等比嵌入图片。测试见 [features-test.cjs](native/features-test.cjs)、[ui-test.cjs](native/ui-test.cjs) |
| [pdfraw.inc](native/pdfraw.inc) · [action.inc](native/action.inc) · [validate.inc](native/validate.inc) · [regions.inc](native/regions.inc) | v0.4.0：静态动作字典读取与分类、必填与多行校验项、图像与扫描页分区。测试见 [actions-test.cjs](native/actions-test.cjs)、[required-test.cjs](native/required-test.cjs)、[regions-test.cjs](native/regions-test.cjs)、[frames-test.cjs](native/frames-test.cjs)、[ui-v4-test.cjs](native/ui-v4-test.cjs) |
| [limits.inc](native/limits.inc) · [manual.inc](native/manual.inc) · [roles.inc](native/roles.inc) · [tables.inc](native/tables.inc) · [appearance.inc](native/appearance.inc) | v0.5.0：限制来源与批注状态（A035/P006）、补填框对象与像素冲突（P049）、角色分区与回退证据（P025/A026）、只读逻辑表导出（P033）、原生域外观与字体证据（A030）。合成样例 [v5-sample.cjs](native/v5-sample.cjs)。测试见 [limits-test](native/limits-test.cjs)、[conflict-test](native/conflict-test.cjs)、[roles-test](native/roles-test.cjs)、[tables-test](native/tables-test.cjs)、[appearance-test](native/appearance-test.cjs)、[ui-v5-test](native/ui-v5-test.cjs) |
| [area.inc](native/area.inc) · [import.inc](native/import.inc) | freeAreas 计算冒号、双栏可用范围，analyse 记录线段和下划线证据，供工作台展示 |
| [classify.inc](native/classify.inc) · [lattice.inc](native/lattice.inc) · [structure.inc](native/structure.inc) · [fold.inc](native/fold.inc) · [tick.inc](native/tick.inc) | v0.7.0：文件分类三层分离（文档类型 / 页面证据 / 可写能力）、描边与细填色线归一的格网恢复、成员表头与行标题、签署列与合计行保护、繁简归一、方框字形分组与确认打勾。测试见 [classify-test.cjs](native/classify-test.cjs)、[structure-test.cjs](native/structure-test.cjs)、[checkbox-test.cjs](native/checkbox-test.cjs)、[ui-v7-test.cjs](native/ui-v7-test.cjs)，合成样张 [v7-sample.cjs](native/v7-sample.cjs) |
| [vendor](vendor/) 与 [示例资料](samples/example-data.json) | PDFium 动态库、中文字体、各自许可证及虚构资料。保持目录结构即可使用，无须旧工程 |

## 构建和复测

本机已编译，无需重建即可运行。重建使用 Zig 0.13.0 的 C++17 工具链，脚本从 PATH 或本机临时工具目录查找 zig.exe，也可显式传入 -Zig 参数。请在当前目录执行。

```powershell
.\native\build.ps1
node native/test.cjs
node native/import-test.cjs
node native/widget-test.cjs
node native/probe-test.cjs
node native/features-test.cjs   # v0.3.0 八项
node native/cross-page-test.cjs # 跨页控件复核
node native/actions-test.cjs    # v0.4.0 A010 按钮动作
node native/required-test.cjs   # v0.4.0 A023 必填与多行
node native/regions-test.cjs    # v0.4.0 P017 图像分区
node native/frames-test.cjs     # v0.4.0 P055 补填框校验
node native/ui-v4-test.cjs      # v0.4.0 真实浏览器拖动、缩放与回滚
node native/limits-test.cjs     # v0.5.0 A035/P006 限制来源与批注状态
node native/conflict-test.cjs   # v0.5.0 P049 对象/像素冲突
node native/roles-test.cjs      # v0.5.0 P025/A026 角色与标签证据
node native/tables-test.cjs     # v0.5.0 P033 逻辑表导出
node native/appearance-test.cjs # v0.5.0 A030 外观与字体证据（含本地模拟字体环境）
node native/ui-v5-test.cjs      # v0.5.0 真实浏览器操作（端口 18797/18798）
node native/classify-test.cjs    # v0.7.0 文件分类（7 种文档类型、混合、未查完整）
node native/structure-test.cjs   # v0.7.0 误填保护与结构恢复（成员表、资产表、分栏、签署列）
node native/checkbox-test.cjs    # v0.7.0 方框字形分组、确认打勾、重开定位
node native/ui-v7-test.cjs       # v0.7.0 真实浏览器操作（端口 18808/18809）
node native/areas-test.cjs       # 6 页 53 项重开、反例、细填色条
node native/ui-v8-test.cjs       # 选框、编辑与逐页填写，端口 18816/18817
node native/ui-extract-test.cjs  # 字段追踪、去值对照和原件交接，端口 18826/18827
node native/run-regression.cjs  # 基础回归（27 套）
node native/parse-trace-test.cjs  # v0.9.1 合成样张和独立 T02 对照
node native/ui-parse-flow-test.cjs  # v0.9.1 详细流程图，端口 18941/18942并写 regression-results.json
node native/ui-test.cjs         # 需要本机 Edge 或 Chrome，用独立端口，不干扰 18766
```

当前 DLL 为 155.0.8057.0，前期核对与 8055 的上游提交相同。公开头文件位于 native/include。字体和 DLL 由宿主在启动时核对摘要。第三方文件含 nlohmann/json、stb_image_write、PDFium 和 Noto Sans SC。预研程序未与内网 PDFKit 链接。页面和历史文档中展示的早期 MuPDF、分类器、模型对照数据不作为当前 C++ 实测。

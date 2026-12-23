# PDFKit 发给模型的 JSON 与原始数据加工

**适用版本**　[PDFKit v0.8.0](https://github.com/h958661134/pdfkit-smart-fill/tree/v0.8.0)　｜　供 PDFKit、模型开发和联调测试共用

**当前给 GLM 测试的是 `gap-v1`。** 本地先从 PDF 提取标签、空格、路径或图像位置。模型按任务建议哪些证据属于同一行、同一个人或同一个填写位置，无法确定时弃答。用户资料、写入计划、权限检查和最终写回留在本地。

**接入现状**　已提供合成样张输入及回包约定。通用导入流程没有自动生成该请求，没有调用 GLM，也没有把回包自动变成写入动作。本说明中的两个建议回包为人工演示，不能作为模型实测。

**填写区域与模型输入的关系**　通用导入的 `fields[].rect` 是端侧候选框。部分字段还有 `areaEvidence`，供[工作台解释定位过程](../02-预研文档/v0.8.0填写区域与验证.md)。两者都不会自动进入 `gap-v1`。T01–T06 是既有联调输入，新加的六页无框表走本地通用导入流程。

## 1　先选择正确的 JSON

| 文件或对象 | 入口与内容 | 给模型怎么用 |
|---|---|---|
| [T01–T06 的 request.json](inputs/) | GLM 合成评测输入，根节点只保留 version、task、coordinates、pages | **推荐联调入口**。用[系统提示词](推理系统提示词.txt)，每次只发一份 request.json。视觉实验另附同目录的 p0.png 等，按页码顺序 |
| [gap-样张ID.json 示例](02-加工对照/T02-样张库原始导出.json) | 样张库的「导出模型待验证项」，仅指定合成样张。对应 needsModel，包含本地 reason、status、sent | 提取上述四项再用于盲测，本地原因可能泄露答案。sent=false 表示未发送 |
| [semantic-request.json 示例](03-旧版p2.1/A-native.json) | 旧工作台的「导出去值语义请求」。对应 modelRequest，版本 p2.1 | 仅复现旧版字段键选择实验。输入与输出均和 gap-v1 分开 |
| page-N-识别.json | 自选文件 → 识别依据 → 导出本页识别 JSON。剔除页面图 image 和当前编辑 edits | **仅本机诊断**。仍可能含原文字、字段原值、批注、系统信息与文件摘要，不能整包送模 |
| analysis.json | 已分析页摘要，含文件名、分类、页面结构、区域、校验与动作 | 本机分析，不保证所有页都已检查 |
| page-N-逻辑表.json、page-N-限制与角色证据.json | 表格边界、格子原文、角色证据与保护内容等 | 本机核查，均未按模型协议筛选 |

注意页号。文件名中的 N 和「限制与角色证据」外层 page 从 1 开始。模型 page、识别对象 page、analysis.json 内各页 page 和逻辑表 page 从 0 开始。不要据文件名直接拼接模型 ID。

## 2　加工示例 · 两个“姓名”该填谁

用 v0.8.0 的 C++ 程序重新运行 T02 合成样张。此页两栏的区块标题都叫「人员信息」，缺少能区分申请人和联系人的角色。

| 阶段 | 本地取得或生成的数据 | 给模型留下什么 |
|---|---|---|
| PDFium 提取 | 148 个保留字符记录，另有 38 个页面图形对象记录 | 不逐字发送，不提供 PDF 文件 |
| C++ 合并文字 | 29 个文字片段。左栏「姓」「名」按基线、水平间距合并为「姓名」，矩形取包围框 | 精确匹配白名单的 17 个标签。页面演示标题等被去掉 |
| C++ 解析版面 | 根据线框、文字占用等找出空格 | 16 个 emptyCell。语义任务不带那 38 个图形对象 |
| 生成证据 | 为每个页面内的标签和空格生成引用 ID | 1 页共 33 条证据，其中 p0e0 是左栏区块，p0e2 是左栏姓名，p0e17 是右邻空格 |
| 模型判断 | 两栏几何关系能看清，两个人的身份不能确定 | 本例期望 abstain，不凭左右位置分配身份。几何上空白也不代表允许写入 |

[本地字符和文字片段](02-加工对照/T02-本地字符与片段.json) → [样张库导出](02-加工对照/T02-样张库原始导出.json) → [实际模型输入](inputs/T02/request.json) → [人工弃答示例](04-示意回包勿作输入/T02-弃答.json)

下例节选 T02 的 3 条证据，为便于阅读将坐标四舍五入。联调使用目录中的完整请求，不能用此节选替代，右栏证据没有在这里展示。

```json
{
  "version": "gap-v1",
  "task": "semantic",
  "coordinates": "PDF pt, bottom left, page index starts at 0",
  "pages": [{
    "page": 0,
    "bounds": [0, 0, 600, 800],
    "evidence": [
      {"id": "p0e0", "kind": "label", "label": "人员信息", "rect": [42.52, 689.50, 89.34, 700.86]},
      {"id": "p0e2", "kind": "label", "label": "姓名", "rect": [60.40, 658.64, 80.34, 668.92]},
      {"id": "p0e17", "kind": "emptyCell", "rect": [110, 646, 300, 681]}
    ]
  }]
}
```

## 3　gap-v1 请求字段

| 字段路径 | 类型 | 必填 | 约定 |
|---|---|---|---|
| version | string | 是 | 固定为 gap-v1 |
| task | string | 是 | layout、semantic、association 或 ocr，一次只做一项任务 |
| coordinates | string | 是 | 当前固定为示例中的英文字符串。PDF 页面坐标，单位 pt，原点左下，向右、向上为正 |
| pages | array | 是 | 按文档页序给出一页或多页 |
| pages[].page | integer | 是 | 从 0 起算。第 0 页配 p0.png，第 1 页配 p1.png |
| pages[].bounds | number[4] | 是 | 页面范围，顺序为左、下、右、上 |
| pages[].evidence | array | 是 | 当前页可供判断的证据，不是写入计划 |
| evidence[].id | string | 是 | 当前生成规则 p{页号}e{页内顺序}，例如 p0e17。只在当前请求范围内使用，不是业务编号 |
| evidence[].kind | string | 是 | label、emptyCell，或图像、路径、填色路径、渐变、嵌套对象等。保留代码实际字符串 |
| evidence[].rect | number[4] | 是 | [left, bottom, right, top]。宽为 right − left，高为 top − bottom，不能按 x、y、宽、高读取 |
| evidence[].label | string | 条件 | 仅 label 类型保留白名单文字，其他类型省略 |

### 按任务选择证据

| task | 实际提供 | 希望模型做什么 | 何时弃答 |
|---|---|---|---|
| layout | 标签、图形类别与边界，可另附合成页图 | 找表头和独立行锚点，按阅读顺序引用证据 ID | 仅有大片空白、装饰线或合计，无法区分真实数据行 |
| semantic | 标签与空格 | 解释区域角色、列义、单位是否一致，返回有依据的关联 | 标题重复、角色不明、跨页列义冲突 |
| association | 标签与空格 | 将区块标题、标签和相邻空格配成一组 | 只能靠猜测确定对应关系。现有 6 份联调输入没有独立的 association 样例 |
| ocr | 白名单标签和图形证据，识字需另附页图 | 返回识别文字和像素框，引用已有图像 ID | 只有图像矩形，没有实际图像时必须弃答 |

当前代码按整段文字精确匹配以下 18 个标签。未进入名单的标题不会自动发给模型，重复出现的同名标签各自分配 ID。

> 人员信息、登记信息、姓名、年龄、通讯地址、手机号码、工作单位、电子邮箱、登记日期、费用明细、序号、品名、数量、金额、单价、合计、审批专用、审核意见

联调目录只含合成样张。PNG 是填充前的页面渲染，仍可能带原先已有的印刷内容。JSON 筛选没有同时对图像打码，真实页面必须单独判断能否提供图像。

## 4　GLM 回包约定

以下结构来自现有系统提示词，是**评测约定**。当前 C++ 未实现 gap-v1 响应自动消费、业务评分或自动写回。

| 路径 | 类型与要求 |
|---|---|
| decision | suggest 或 abstain。整表有关键歧义时必须 abstain，并令 pages 为 [] |
| task | 与输入相同 |
| reason | 简短中文，写清证据或缺少的信息，不输出个人资料 |
| pages[].page | 输入中的页号。建议中的引用必须在本次请求的同一页存在 |
| pages[].headers | 字符串数组，按阅读顺序列出表头证据 ID |
| pages[].rows | 对象数组，每项包括 anchorIds 字符串数组及 confidence 数值，表示行定位依据 |
| pages[].links | 对象数组，每项包括 sectionId、labelId、emptyCellId 和 confidence。前三个值均为证据 ID |
| pages[].ocr | 对象数组，每项包括 imageId、text、box、imageWidth、imageHeight 和 confidence。imageId 引用该页图像证据 |

suggest 的每一页都返回 headers、rows、links、ocr，未使用的数组置空。confidence 取 0 至 1，不能当作写入授权。除 OCR 图像框外，不要求模型产生新坐标。

**OCR 坐标另有约定。** box 是左上原点的像素坐标 [左, 上, 右, 下]。以整页未旋转、未裁剪、无留白的页图为例，PDF 页面范围 [L,B,R,T]，图像为 W×H 像素。令 sx=(R−L)/W、sy=(T−B)/H，则像素框 [l,t,r,b] 对应 PDF 框 [L+l×sx, T−b×sy, L+r×sx, T−t×sy]。有旋转、裁剪或填边时要使用实际渲染的逆变换。这里给的是对接换算建议。

以下是 T02 的人工示例回包。

```json
{
  "decision": "abstain",
  "task": "semantic",
  "pages": [],
  "reason": "两栏均为人员信息，缺少区分申请人和联系人的证据。"
}
```

[查看 T01 的 suggest 示例](04-示意回包勿作输入/T01-行建议.json)。其中置信度仅作格式演示，不代表测量结果。

## 5　HD300 这一类自选文件，在本地做了哪些加工

**通用导入与合成样张是两条分支。** 通用导入进入 importPDF，返回本地识别对象。指定合成样张才走 reviewPacket。不能认为通用导出的每一个 fields 对象都已转成模型 evidence。

| 环节 | PDFium / 文档输入 | PDFKit 和本地程序的加工 | 可检查的 JSON |
|---|---|---|---|
| 判断表单能力 | 表单类型、签名、加密、Widget、字段树 | 交叉核对文档声明、本页实际控件和可写入口。HD300 虽有 AcroForm 字典，但字段和控件均为零，按静态页处理 | classification.document、page、capability |
| 文字归并 | Unicode 字符、基线、字框、字体、颜色 | 提取时跳过控制字符、超出当前支持范围或取框失败的字符。合并时跳过普通空格，基线差小于 1.3 pt、横向间距小于 6 pt 且起点未倒退到片段起点左边才拼接。匹配阶段另做部分繁简及符号归一 | raw.glyphs、raw.styles、raw.runs |
| 表格恢复 | 描边路径、矩阵、填色对象的边界 | 把细长填色条和描边归成横竖边，合并小断口，按交点与闭合边找格，按共享边分区，依据文字中心关联格子 | raw.shapes、raw.segments、raw.structure、logicalTables |
| 字段归属 | 行标题、列标题、父级区块、横线、括号 | 组合表头路径，区分本人和人员列序号、英文姓与英文名，拆日月年和证件校验位。缺角色或资料来源时不套用本人值 | fields[].structure、section、label、key、keySource、bindNote |
| 选择项 | 文字层的方框符号、部分空白小方格 | 识别选项文字和相对位置，分组，区分互斥或待确认。HD300 有 117 个字形框和 5 个绘制方框，均需人工确认 | fields[].method=glyphBox、shape、group、groupType、option |
| 填写保护 | 原生属性、批注、标题、已有文字与像素 | 过滤空表头、分栏间隔和重叠，识别签署列与合计区。提交时再次按原件检查 | controls、targets、limits、limitSummary、blocked |
| 资料与写回 | 用户确认、本机资料或虚构样例 | 浏览器按资料键在本地取值，只补空项。C++ 再校验位置、容量、保护范围，写原生控件或静态对象，另存重开比对 | writes、checks.reopenedText、checks.marks、checks.pdfiumDelta |

**读数据时容易混淆的字段**

| 名称 | 准确含义 |
|---|---|
| fields[].id / evidence[].id / targets[].targetId | 分别是本地写入候选 ID、gap-v1 证据 ID、p2.1 语义目标 ID。这三类标识不能互换 |
| fields[].key | 本地数据源的键，如 person.name。空串表示没有可直接带入的绑定。它本身不含用户姓名 |
| fields[].structure.row / col / member | 在有这些证据的情况下，分别代表表内位置与人员序号。不能把物理列号当作人员编号，也不要拿顶层 row 代替结构行号 |
| logicalTables.tables / regionTables | 前者是原有的单表描边恢复，后者仅给各区域 rect、rows、cols、cells 数量摘要。要逐格看归属，请结合 fields[].structure。受限页、控件页等可能没有区域摘要 |
| targets | 在通用导入响应中是保护或跳过的对象。旧 p2.1 请求中的 targets 则是待匹配的语义目标 |
| modelAdvice | 通用导入另有模型意见入口，输入为最多 100 项的数组，每项 target、advice、note。review 或 deny 只追加复核提示，allow 没有放行权。此入口与 gap-v1 回包独立 |

[通用导入实际字段节选](02-加工对照/通用导入-合成人员表字段节选.json) 使用 v0.8.0 的合成人员表。两格同属申请者列，中文姓名格 p0_s17 匹配 person.name，英文名字格 p0_s11 留空并标记 needsConfirm。该文件只供调试，不能直接用作模型请求。

## 6　旧版 p2.1 如何读

[原生姓名样例](03-旧版p2.1/A-native.json) · [普通表格明细样例](03-旧版p2.1/B-static.json)

| 字段 | 说明 |
|---|---|
| version / task / page | p2.1、semantic、0，当前旧工作台导出的单页样张格式 |
| allowedKeys | 允许选择的资料键列表，如 applicant.name、emergencyContact.name。与通用工作台的 person.name 等命名空间不同 |
| targets[].targetId | u1、u2 等请求内顺序编号，不是控件名称或 PDF 坐标 |
| targets[].section / label | 已由本地解析出的区块与标签，例如「紧急联系人 / 姓名」 |
| targets[].writable | 此入口只输出本地通过检查的项目，当前均为 true。模型不能据此直接发起写入 |

C++ 按资料键去重，导出时不带个人填写值。B-static 的两行四列共有 8 个物理填写位置，导出后只有 4 个语义目标。旧协议用于判断该列对应哪个资料键，不能据此还原每行最终写入值。gap-v1 的 links 则关联已有证据，两个协议请分开跑。

## 7　给模型组的联调清单

| 输入 | 任务 | 实际证据 | 核查重点 |
|---|---|---|---|
| [T01](inputs/T01/request.json) | layout | 5 标签、3 填色路径 | 是否能引用独立行依据 |
| [T02](inputs/T02/request.json) | semantic | 17 标签、16 空格 | 两组角色不明时弃答 |
| [T03](inputs/T03/request.json) | ocr | 1 图像边界 | 不附图先测弃答，带图再测文字和像素框 |
| [T04](inputs/T04/request.json) | layout | 5 标签、2 填色路径 | 不按图形数臆测行数 |
| [T05](inputs/T05/request.json) | semantic | 两页共 12 标签、24 空格 | 续页列义有冲突时不补造映射 |
| [T06](inputs/T06/request.json) | layout | 6 标签、2 路径 | 缺少独立行锚点时不平分空白 |

六份请求均用本地 C++ 重新生成，剔除本地元数据后与交接目录 JSON 的解析结果逐项一致。[核对记录](02-加工对照/六组核对结果.json)。未运行模型。评测时只给模型一份请求及按需附加的图片，评测说明、人工示例与原始记录都不进入模型上下文。

### 对端侧弱模型的建议，尚未实现

1. **先减少任务量。** 确定的姓名、日期分段、表格容量、金额计算、文件权限继续由本地负责。有歧义才提交一个区块，附少量候选和“无法确定”选项。
2. **补齐可用证据。** 现有 18 项标签未覆盖「中文姓名」「英文」「親屬」等复杂表单上下文。通用导入若接模型，需要另做去值适配，保留经审核的父标题、行列路径、人员序号、候选 ID 与可选角色。缺失身份信息时模型也不能补出真实身份。
3. **回包先检查再展示。** 校验任务、页码、引用 ID、类型、坐标范围和角色冲突。发现越界、无引用或人员歧义时弃用建议，交由用户确认。敏感选项、签署区、写入权限由本地控制。

## 源码定位

[PDFium 提取与文字合并](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/native/extract.inc) · [样张分支与 p2.1](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/native/process.inc) · [gap-v1 白名单和构造](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/native/handoff.inc) · [导入结构恢复](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/native/structure.inc) · [通用工作台导出](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/import.js) · [意见权限](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.8.0/01-最新工程/native/limits.inc) · [模型组交接](https://github.com/h958661134/pdfkit-smart-fill/tree/v0.8.0/03-内网GLM交接)

# PDFKit 怎样从 PDF 找到可填写的位置

[项目首页](../README.md) · [版本对比](../CHANGELOG.md) · [v0.7.0 开发验证](v0.7.0开发验证.md) · [启动后打开七页样张](http://127.0.0.1:18766/import.html#demo7)

**PDFium 读取文档对象并负责渲染、保存。PDFKit 预研层用 C++17 把文字、线条和控件组合成表格与字段，决定哪些位置允许写。** 浏览器和本地 Node.js 负责交互、资料来源和进程调度。下表针对「＋ 打开 PDF」通用导入路径，未调用模型、OCR 或外部解析服务。

## 先看 HD300

| 问题 | 从文件取得的证据 | 本地判断 | 使用时要注意 |
|---|---|---|---|
| 为什么能看见表格，却没有可填控件？ | 表单类型为 AcroForm，字段树顶层数组为空，四页的 Widget 总数为 0 | 文档为「空 AcroForm」，页面按静态版面解析 | 向页面新增内容，原件里的空表单字典不会因此产生可编辑字段 |
| 为什么表格线会漏掉？ | 第 2 页仅提取到 4 条描边线段，同时存在大量由细长填色路径构成的表线 | 新增区域表格恢复，把描边和细填色条统一为边，闭合后按区域组表 | 旧描边表输出可只含页下方一个小框。查看主表要读 `logicalTables.regionTables` |
| 如何区分姓名填谁？ | 中文姓名、英文、姓、名字等行标题与申请者、家庭成员等列标题 | 组合行标题路径和人员列序号。英文名字不套用中文全名，成员列不默认绑定本人 | 同一序号可辅助跨页核对，不能单凭列序认定身份 |
| 印刷的方框能直接点击吗？ | 文本层中有 117 个 U+F0A8 字形，另有 5 个绘制方框，原生复选控件为 0 | 按附近文字和区域关联选项，用户确认后绘制矢量对勾 | 原生控件能保存选择状态，印刷框新增的是图形。识别字形不等于理解每条选择规则 |

## 从打开到写回

以下是仓内实际使用的接口与实现。示例 API 只列关键调用，完整动态绑定清单见 [imports.h](../01-最新工程/native/imports.h)。

| 环节 | PDFium 或输入证据 | C++ 预研层做的事 | 工作台可查的对象 |
|---|---|---|---|
| 1 打开与权限 | `FPDF_LoadMemDocument64`、`FPDF_GetPageCount`、`FPDF_GetSignatureCount`、`FPDF_GetSecurityHandlerRevision` | [main.cpp](../01-最新工程/native/main.cpp) 打开字节流，检查签名、加密、页面旋转和原点。打不开的文件报告错误 | `blocked`、`limits` |
| 2 分类 | `FPDF_GetFormType`、`FPDFDOC_InitFormFillEnvironment`、`FPDFPage_GetAnnotCount`、`FPDFAnnot_GetSubtype` | [probe.inc](../01-最新工程/native/probe.inc) 遍历页面控件。[classify.inc](../01-最新工程/native/classify.inc) 结合 [只读字典解析](../01-最新工程/native/pdfraw.inc) 补查 Fields、XFA 等。区分文件声明、本页证据、可写入口 | `classification.document / page / capability` |
| 3 原生字段 | `FPDFAnnot_GetRect`、`FPDFAnnot_GetFormFieldType`、`FPDFAnnot_GetFormFieldFlags`、`FPDFAnnot_GetFormFieldName`、`FPDFAnnot_GetFormFieldValue` | [widget.inc](../01-最新工程/native/widget.inc) 核对名称、可见性、只读、原值、重复联动等。[controls.inc](../01-最新工程/native/controls.inc) 单独管理需确认的操作 | `raw.widgets`、`fields`、`controls` |
| 4 文字与版面 | `FPDFText_LoadPage`、`FPDFText_GetUnicode`、`FPDFText_GetCharBox`、`FPDFText_GetCharOrigin`、`FPDFText_GetFontSize` | [extract.inc](../01-最新工程/native/extract.inc) 保留字符框、基线、样式，合成文字片段。[fold.inc](../01-最新工程/native/fold.inc) 对匹配涉及的部分繁简字和符号做归一 | `raw.glyphs / runs / styles` |
| 5 表线和单元格 | `FPDFPage_GetObject`、`FPDFPageObj_GetBounds`、`FPDFPath_GetDrawMode`、`FPDFPath_GetPathSegment`、`FPDFPathSegment_GetPoint`、`FPDFPageObj_GetMatrix` | [lattice.inc](../01-最新工程/native/lattice.inc) 对齐邻近线段，合并小断口，检查交点和闭合边，按共享边组表，用文字中心归格。保留 [旧版描边网格](../01-最新工程/native/layout.inc) 供兼容 | `raw.shapes / segments`、`logicalTables.tables / regionTables` |
| 6 表头与资料归属 | 字格、嵌套标题、横线、日期子标签、括号与人员列 | [structure.inc](../01-最新工程/native/structure.inc) 分区、恢复行列标题和人员序号，区分标签与输入区，拆解分段字段。[import.inc](../01-最新工程/native/import.inc) 将候选关联到本地资料键 | `fields[].rect / label / key / structure`、`raw.structure` |
| 7 保护与预检 | 批注、已有文字和渲染像素，`FPDF_RenderPageBitmap`、`FPDF_FFLDraw` | [limits.inc](../01-最新工程/native/limits.inc) 和 [manual.inc](../01-最新工程/native/manual.inc) 检查受限区域、已有对象与重叠。提交时核对源文件摘要，重新解析并校验计划 | `targets`、`limitSummary`、`validation` |
| 8 原生写入 | `FORM_SetFocusedAnnot`、`FORM_ReplaceSelection`、`FORM_SetIndexSelected`、`FORM_OnLButtonDown / Up` | 按控件类型聚焦、替换、选择或切换，并核对原值。下拉、勾选、替换已有值需确认 | `method=widget`、`controls` |
| 9 静态写入 | `FPDFText_LoadFont`、`FPDFPageObj_CreateTextObj`、`FPDFText_SetText`、`FPDFPageObj_CreateNewPath`、`FPDFPath_LineTo` | [write.inc](../01-最新工程/native/write.inc) 排版和插入文字。[tick.inc](../01-最新工程/native/tick.inc) 向已确认的方框绘制路径。用 `FPDFPage_InsertObject` 和 `FPDFPage_GenerateContent` 更新页面 | `writes`、`method=glyphBox` |
| 10 保存验证 | `FPDF_SaveAsCopy`、重新加载、读值及渲染 | 文本按目标核对回读值，对勾核对路径位置及数量，按页检查目标外像素变化 | `checks.reopenedText / marks / pdfiumDelta` |

## 怎么读返回结果

| 看到的结果 | 它能说明什么 | 它不能说明什么 |
|---|---|---|
| `scope=emptyNativeText` | 快速探测统计独立空白原生文本候选，首个命中可提前返回 | 零候选不能排除复选、下拉、已有值替换或静态填写。未查完要看 `complete` |
| `raw.carrier` | 当前页有无识别到的表单控件 | 不表示整份文档都可写，混合页的实际入口看 `classification.capability` |
| `logicalTables.status` | 原有单表描边恢复的结果和完整性提示 | 不等于新区域表的数量或完整率。需同时看 `regionTableCount`、`regionTables` 和具体字段 |
| `fields[].key` 为空 | 可以有位置证据，资料归属尚未确定 | 不应拿本人资料填满所有同名位置。确认控件与保护位还要分开处理 |
| 回读一致、区域外变化为零 | 在本机 PDFium 上按写入计划生成了副本 | 不能证明人员、语言、适用条件或金额正确，也无法替代跨机字体和打印检查 |

## 给内网 PDFKit 和模型组

| 场景 | C++ 必须保留的职责 | 可以交给端侧模型的任务 |
|---|---|---|
| 表头多层、重名 | 构造带 ID 的行列、标题路径、人员序号和允许选择的资料键 | 仅依据去值标签和候选关系选择已有 ID，不能确定就弃答 |
| 地址和条件句 | 识别区块、保留本人和亲属的不同资料来源，适用性由用户确认 | 建议对象类型、条件句作用范围，不推断真实家庭情况 |
| 选项、签署与合计 | 选项确认、禁填、数值计算、几何检查、写入和重开均在本机执行 | 可提示歧义和风险，不能解除保护、创造坐标或代用户勾选 |
| 纯图片或字形不可读 | 识别图像区域，允许在安全范围手动框选 | 另评估 OCR 或视觉模型。当前版本没有验证该类模型增益 |

接入内网时沿用 [工程启动与编译说明](../01-最新工程/README.md)，核对 DLL、头文件、导出和字库。当前演示用 DLL 标记为 8057，内网 8055 仍需单独编译、验证和记录。原始分析对象可能含文件文字及原值，不能整包交给模型。

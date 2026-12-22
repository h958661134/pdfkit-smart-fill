# PDFium 8055 的工程可行性

## 版本与表单字段读写能否确认

### Takeaway
上游 8055 具备枚举原生控件、交互式填表和保存的基础。已有文本控件值得优先打通，无法据此承诺所有控件或内部版本的填充成功率。[官方分支](https://pdfium.googlesource.com/pdfium.git/+log/refs/heads/chromium/8055) [官方填表测试](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/fpdf_formfill_embeddertest.cpp#1625)

### Cited Findings
- 核对上游 chromium/8055 HEAD 为 a5a7089234f121990b336b3841008009dca143bf，已取回核对该提交对应的 public 目录 22 个顶层头文件。[官方分支](https://pdfium.googlesource.com/pdfium.git/+log/refs/heads/chromium/8055) [接口目录](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/)
- FPDF_GetFormType 提供文档层提示，逐页 FPDFPage_GetAnnotCount / GetAnnot，过滤 FPDF_ANNOT_WIDGET，读 FPDFAnnot_GetRect、GetFormFieldName、GetFormFieldAlternateName、GetFormFieldType、GetFormFieldValue、GetFormFieldFlags、IsChecked 等。区分字段与同一字段的多个显示控件。[表单类型](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_formfill.h#1770) [注释和表单字段](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_annot.h#675) [控件分组](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_annot.h#962)
- 未见公开通用 FPDFAnnot_SetFormFieldValue。FPDFAnnot_SetStringValue 只写注释字典的字符串，不负责重建显示外观。内部文本编辑保存流程明确执行 SetValue、ResetFieldAppearance、UpdateField。[注释实现](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/fpdf_annot.cpp#1102) [文本域保存实现](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/formfiller/cffl_textfield.cpp#157)
- 候选链为 FPDFDOC_InitFormFillEnvironment → FORM_OnAfterLoadPage → FORM_SetFocusedAnnot 或 FORM_OnFocus → 必要时 FORM_SelectAllText → FORM_ReplaceSelection（UTF-16LE，无返回值）→ FORM_ForceToKillFocus → 读回 → FPDF_SaveAsCopy。上游有聚焦插入 Hello 的测试、另有输入 ABC 失焦保存重验图像的测试，二者均不能证明中文全链通过。列表、组合框另有 FORM_SetIndexSelected，复选、单选建议先读状态、按需模拟点击并复核，避免重复点击反选。[交互接口](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_formfill.h#1456) [选项接口](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_formfill.h#1781) [上游插入测试](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/fpdf_formfill_embeddertest.cpp#1625) [上游保存测试](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/fpdf_formfill_embeddertest.cpp#1409)
- 渲染表单时应先用 FPDF_RenderPageBitmap 等渲染页面，再 FPDF_FFLDraw 绘制交互控件。[绘制说明](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_formfill.h#1735)

### Inferences
- 按每个可填区域分流。同页原生控件优先，抑制重叠静态候选。原生域检查只读、已有值、可见性、重复控件、格式校验。保存新副本重开后，同时核对逻辑值、外观流 /AP 的显示效果、另一独立引擎及打印结果。勿以直接写 V 或叠字掩盖原生域写入失败。

### Gaps
- 未获得内部 commit、补丁和构建，需核对符号导出、实验接口、V8/XFA 开关、表单回调及字体资源。没有内部端到端实测或准确率证据。

## 普通 PDF 与扫描件能否识别填入

### Takeaway
公开接口提供文字位置、图形、结构树、页面图像和页面编辑原语，未在上述公开头文件中发现通用表格识别、OCR 或空白字段语义识别接口。[公开接口目录](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/)

### Cited Findings
- 可用 FPDFText_GetUnicode / FPDFText_GetCharBox 取文字及位置，FPDFPage_CountObjects、FPDFPath_CountSegments、FPDFPageObj_GetMatrix、FPDFFormObj_GetObject 处理线框及嵌套对象，已有标签可读结构树。[文字](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_text.h#261) [图形](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_edit.h#1217) [嵌套对象](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_edit.h#1755) [结构树](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_structtree.h#18)
- FPDF_RenderPageBitmap 输出位图。FPDF_DeviceToPage / FPDF_PageToDevice 的渲染起点、尺寸及旋转需一致。[坐标说明](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdfview.h#1025)
- 静态副本可试 FPDFText_LoadFont → FPDFPageObj_CreateTextObj → FPDFText_SetText → 设置位置矩阵 → FPDFPage_InsertObject → FPDFPage_GenerateContent → FPDF_SaveAsCopy。SetText 经字体映射 Unicode，返回成功不足以证明每个汉字可显示。FPDF_SUBSET_NEW_FONTS 为实验性子集选项。[字体](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_edit.h#1422) [映射实现](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/fpdfsdk/fpdf_edittext.cpp#370) [生成页面内容](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_edit.h#259) [保存](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_save.h#44)
- 可检查 FPDF_GetDocUserPermissions、FPDF_GetSignatureCount 及 DocMDP 权限。读取这些信息不构成签名有效性验证。[文档权限](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdfview.h#686) [签名](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf/public/fpdf_signature.h#141)

### Inferences
- 普通 PDF 先用文字邻近、下划线、框线和空白几何定位，版面复杂或无可用文字时转 OCR/视觉模型。保留模型缩放补边、裁剪和纠偏的逆变换，再映射页面四角。避免把表格所有空单元格均视为待填。
- 静态路径先在预览层支持可编辑、撤销，用户确认后才落为页面文字副本，不产生原生交互表单。验证有授权的中文字库、字号缩放和长地址换行、罕见字、文件增量、原内容未损坏。原生表单字体需独立验证。
- 预研建议对已签名、权限不符、XFA 或依赖复杂脚本的文件暂停自动写入，原件不动。不承诺增量保存一定保持签名有效。

### Gaps
- 无内部样本、端侧资源和复测数据，无法确认规则覆盖率、OCR 或大模型增益、中文显示和性能上限。


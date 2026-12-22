# 苹果智能填表对标边界

## 苹果跨端公开验证了什么

### Takeaway
- 对标共性体验可定义为发现表单区域，点击输入或使用授权资料建议，用户复核、修正、保存，漏检可手动添加文本框。苹果公开过静态表单、扫描文稿相关能力，但覆盖率需单独测。[WWDC22](https://developer.apple.com/videos/play/wwdc2022/10089/) [iPadOS 17 新功能，第 5 页](https://www.apple.com/mideast/ipados/ipados-17/a/pdf/en/iPadOS_All_New_Features_KWEN.pdf#page=5) [iPhone 指南](https://support.apple.com/zh-cn/guide/iphone/iph1d3607e5c/ios) [Mac 指南](https://support.apple.com/zh-cn/guide/preview/prvw35725/mac)

### Cited Findings
- 苹果自身的 PDFKit 在 WWDC22 约 2 分 58 秒介绍，即使文件原本没有内建文本字段，也可自动识别表单并逐栏输入。前一段另述按需 OCR。该资料只说明苹果能力，不能用来证明项目团队同名 PDFKit 的能力。[Apple WWDC22](https://developer.apple.com/videos/play/wwdc2022/10089/)
- 自 iPadOS 17 的功能说明就将智能检测与增强型自动填充分列，前者涵盖文件、邮件、扫描文稿，后者说明使用端侧语言模型识别可填栏位，举例填姓名、地址。[iPadOS 17 新功能第 5 页](https://www.apple.com/mideast/ipados/ipados-17/a/pdf/en/iPadOS_All_New_Features_KWEN.pdf#page=5) [iOS 17 新功能第 10 页](https://www.apple.com/ios/ios-17/pdf/iOS_All_New_Features.pdf#page=10)
- iPhone 预览中可点栏选择自动填充建议或输入，添加签名或文本框。iPhone 通用指南说明特定情况下可一次填多个关联栏位，先确认修改，也可选择其他联系人。[预览操作](https://support.apple.com/zh-cn/guide/iphone/iphd7e3c0c74/ios) [填写表单](https://support.apple.com/zh-cn/guide/iphone/iph1d3607e5c/ios)
- Mac 预览可用本人或他人的联系人资料，明确指出并非所有 PDF 都支持增强型自动填充，无法直接键入可添加文本框。[Mac 预览指南](https://support.apple.com/zh-cn/guide/preview/prvw35725/mac)

### Inferences
- 建议按共性体验立项，分别记录“能点、能正确建议、能保存”三项结果，允许手动纠错。端侧语言模型的说明不足以推导需采用哪一种特定大模型、OCR 或写回架构。

### Gaps
- 未取得苹果实机结果，官方材料未提供中文准确率、复杂栏位覆盖率、是否统一创建持久化 AcroForm 控件或具体模型参数。无依据承诺与苹果效果一致。

## 个人资料与多行明细分别怎么对标

### Takeaway
- 个人联系信息建议有苹果同类产品依据。多行明细自动填入按业务扩展立项，独立验收。[Mac 预览](https://support.apple.com/zh-cn/guide/preview/prvw35725/mac) [Apple WWDC25](https://developer.apple.com/videos/play/wwdc2025/272/)

### Cited Findings
- 苹果 Vision 的 RecognizeDocumentsRequest 可提取图像中的表格边界及单元格行列归属。演示针对文档结构读取，与预览中填写联系人信息分属不同能力。[WWDC25 读取文档](https://developer.apple.com/videos/play/wwdc2025/272/) [iPhone 表单操作](https://support.apple.com/zh-cn/guide/iphone/iph1d3607e5c/ios)

### Inferences
- 同一份中文个人资料表派生原生控件版、无控件文字版、图像扫描版，增加英文镜像对照。设虚构联系人，刻意把申请人与紧急联系人并列，包含已填值和须留空的审批区。固定设备、系统版本、语言地区、App、入口和联系人数据。每次从原文件开始，逐栏记录可点、建议、错填、漏填、手工修正次数，记录整表用时及另存后跨阅读器重开显示。未提供功能也要记录，手工补填另计。
- 明细使用相同业务样本与人工金标比较。预置几条值互异且包含空值的记录，改变列顺序，插入合并表头、重复表头、合计行、已有数据以及容量不足的表格。记录整行正确率、串行串列、覆盖与静默丢行、整单无误率。父子字段分清，记录 ID 与目标逻辑行固定映射，预览确认后保存。苹果实机如无对应入口标“未观察到”，不算零分，也不声称超越。

### Gaps
- 本次查阅的官方资料未证明“预览”支持任意多行明细从外部数据批量匹配并写入 PDF。不能将多栏个人资料自动填充等同于多行记录导入。

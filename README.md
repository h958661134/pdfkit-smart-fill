# PDFKit 智能填表预研

[版本差异与内网验收](CHANGELOG.md) · [首版 v0.1.0](https://github.com/h958661134/pdfkit-smart-fill/tree/v0.1.0) · [首版至 main 的变化](https://github.com/h958661134/pdfkit-smart-fill/compare/v0.1.0...main)

[预研结论与目录](00-结论与目录.md) · [自选 PDF 能力表](02-预研文档/自选PDF识别与编辑.md) · [工程说明](01-最新工程/README.md) · [GLM 开发交接](00-GLM接手提示词.md) · [反馈问题](https://github.com/h958661134/pdfkit-smart-fill/issues/new/choose)

当前版本用 PDFium 和 C++17 识别控件、文字和表线。用户可逐页核对自动带入的资料、修订草稿、框选空白区域补填，再生成并验证副本。扫描图可手动补填，OCR 和真实内网 GLM 增益待测。内网 PDFKit SDK 尚未接入。

当前交付 **v0.9.2** · [下载固定版 ZIP](https://github.com/h958661134/pdfkit-smart-fill/archive/refs/tags/v0.9.2.zip) · [与首版对比](https://github.com/h958661134/pdfkit-smart-fill/compare/v0.1.0...v0.9.2) · [与 v0.9.1 对比](https://github.com/h958661134/pdfkit-smart-fill/compare/v0.9.1...v0.9.2)

可自动带入姓名、电话等资料，保存前由用户核对。扫描件需手动画框。能识别部分合并格，用户自行导入的文件暂不支持合并、拆分单元格。

[11 步详细解析演示](http://127.0.0.1:18766/parse-flow.html)　[逐步接口与验证记录](02-预研文档/v0.9.1详细解析流程.md)　[18 项量化能力表](02-预研文档/PDFKit智能填表能力与模型分工.xlsx)

以合成样张第 1 页为例，105 个字形归并成 35 段文字，26 条描边线段还原出 50 个逻辑格。结合标签、角色和保护规则后得到 33 个字段和 6 个保护目标。点开节点 05、06 和 10，可查看填写框怎么算、为什么弃填、保存前怎么复核。

Excel 的 D–H 列按用户场景说明能做什么、做不到什么、样张实测结果、待验证问题和补齐缺口的可行性。点列上方的「+」可展开 I–L 列的模型分工和 M–Q 列的原始技术条件与测试方法。

[数据结构抽取演示](http://127.0.0.1:18766/extract.html)　[五步讲解与字段对照](02-预研文档/v0.9.0数据结构抽取.md)

从「中文姓名」的单字框逐步看到文字片段、逻辑格、人员列和资料键。也可以在工作台选中任意原件的候选字段后点击「数据结构抽取」。模型页只展示独立的 T02 合成请求。

[处理流程图](01-最新工程/flow.svg)　[本机演示](http://127.0.0.1:18766/import.html#flow)

**先看处理流程。** 启动工作台后点顶部「处理流程」，可查看整份文件的草稿或副本核验状态、本页控件、静态位置与逻辑格数量。点「查看定位依据」跳转到当前页的具体填写框。

**先试填写区域。** 双击 [start.cmd](01-最新工程/start.cmd)，在「选样张」中打开「无框基础资料」。点选姓名、年龄或手机，右侧可查看标签字框、实际范围和 PDFium / C++ 调用依据。六页合成表共 53 格，写入后逐格重开匹配。

[六页无框样张](http://127.0.0.1:18766/import.html#demo8) · [填写区域算法与 C++ 接口](02-预研文档/v0.8.0填写区域与验证.md) · [模型 JSON 与加工说明](03-内网GLM交接/模型JSON格式与加工说明.md)

HD300 有空 AcroForm 字典，四页均按静态版面处理。旧版两处误填已消除。实测 45 个资产格逐一写入不同编号后全部回读一致，5 条签署线和 2 条家庭合计线禁止普通补填。试填使用虚构资料，原件和逐页明细不入库。Excel 共 127 项，已实现 71 项、部分实现 10 项、样张验证 15 项、未实现 31 项。

| 想了解什么 | 查看入口 |
|---|---|
| v0.7.0 如何解析和填写 PDF | [七页分类与结构演示](http://127.0.0.1:18766/import.html#demo7) · [PDF 解析原理与接口](02-预研文档/PDF解析与填表能力分工.md) · [开发验证](02-预研文档/v0.7.0开发验证.md) |
| 如何演示 v0.6.0 | [启动后演示](http://127.0.0.1:18766/import.html#tour) · [三页讲解与验证](02-预研文档/v0.6.0演示与验证.md)。看同名字段如何区分两人、合并表头如何定位、换列后如何校验金额。「选样张」可直达 16 个场景 |
| v0.5.0 增加了什么 | [七项改动与验证记录](02-预研文档/v0.5.0开发验证.md) · [启动后打开八页演示](http://127.0.0.1:18766/import.html#demo5) · [逐页演示说明](02-预研文档/自选PDF识别与编辑.md)。第 5 页看角色冲突，第 6 页导出逻辑表，第 8 页试扫描底图补填 |
| v0.4.0 增加了什么 | [四项开发与实测记录](02-预研文档/v0.4.0开发验证.md) · [启动后打开四页演示](http://127.0.0.1:18766/import.html#demo4)。查看按钮动作和必填缺项，区分图片与文字区域，拖动和缩放手绘框 |
| v0.3.0 增加了什么 | [八项开发与实测记录](02-预研文档/v0.3.0开发验证.md) · [启动后打开演示](http://127.0.0.1:18766/import.html#demo)。原生控件需逐项确认，静态文字可换行、插图或单独调整样式 |
| 已实现哪些细项，剩余能力是否可做 | [Excel 能力清单](02-预研文档/PDFKit填表能力清单.xlsx)，前两表列出 127 项当前状态。先看「端侧方案」，再按编号查「开发建议」「能力分工」「输入输出」及验收用例 |
| 现在可以识别和编辑什么 | [70 项识别与编辑能力总表](02-预研文档/识别与编辑能力总表.md)，含自选文件、专用样张、停写和实验范围 |
| 能否快速找到可用表单 | [AcroForm 接口与 100 / 500 页耗时](02-预研文档/AcroForm快速探测.md)，支持只查元数据和跳转到候选页 |
| 如何现场演示 | 启动后打开[能力清单](http://127.0.0.1:18766/brief.html)，或到[导入工作台](http://127.0.0.1:18766/import.html)点击「仅探测 AcroForm」 |

## 下载与更新

本仓库为私有仓库，需要有权限的 GitHub 账号。在允许访问 GitHub 的环境中，可以[下载 main 分支 ZIP](https://github.com/h958661134/pdfkit-smart-fill/archive/refs/heads/main.zip)，或用 Git 保留更新能力。请遵守所在网络的文件引入规定。

```powershell
git clone https://github.com/h958661134/pdfkit-smart-fill.git
Set-Location pdfkit-smart-fill
node 03-内网GLM交接/verify.cjs
.\01-最新工程\start.cmd
```

Windows x64 主机使用 Node.js 24 实测。仓库已包含演示用 exe、DLL 和字库，无需 npm install。启动后默认进入会务演示。可点右上角「＋ 打开 PDF」或进入 [自选文件工作台](http://127.0.0.1:18766/import.html)。先用可信的合成 PDF 验证，真实文档放在仓库外。

已克隆的工作区可在退出演示服务后运行 `git pull --ff-only`，再重复校验和启动。ZIP 解压目录需要重新下载。校验清单覆盖原交接包的工程与文档资产，仓库首页、Git 配置与问题模板不在原清单内。

## PDFium 到底用的哪个版本

| 项目 | 证据与结论 |
|---|---|
| 内网对齐目标 | PDFium `chromium/8055`。工程使用的 [22 份公开头文件](01-最新工程/native/include) 与预研留存的 8055 头文件逐一比对一致 |
| 实际运行库 | **Windows x64 155.0.8057.0**。可查看 [VERSION](01-最新工程/vendor/pdfium-8057/VERSION)、[C++ 加载路径](01-最新工程/native/main.cpp) 和 [启动摘要校验](01-最新工程/server.cjs) |
| 为什么选了 8057 | 预研时没有找到标为 8055 的 Windows x64 预编译包。[官方 8055 分支](https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8055)和[官方 8057 分支](https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8057)核对时都指向 [a5a7089234f121990b336b3841008009dca143bf](https://pdfium.googlesource.com/pdfium/+/a5a7089234f121990b336b3841008009dca143bf) |
| 二进制来源 | [bblanchon 8057 发行页](https://github.com/bblanchon/pdfium-binaries/releases/tag/chromium%2F8057) 的 `pdfium-win-x64.tgz`。重新下载并核验，压缩包 SHA-256 为 `e307d519e42f2e69b1b531f0c2a32dffcdf3891ec0eba60328ba51a57cec01ed`，解出的 DLL 与仓库文件摘要一致 |
| 验收边界 | 上游提交相同，打包补丁、导出符号与构建配置可能不同。下列回归均使用 8057 分发 DLL。内网团队需用自己的 8055 构建与匹配头文件再次验收 |

在仓库根目录通过 PowerShell 查看实际文件版本和 SHA-256。

```powershell
$dll = '.\01-最新工程\vendor\pdfium-8057\bin\pdfium.dll'
(Get-Item -LiteralPath $dll).VersionInfo.FileVersion
(Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash
```

预期版本为 `155.0.8057.0`，SHA-256 为 `55e7ebef29a1ec9523d1adb8b260a73e7dfb0f64d3f0285121d20ecd6148ef18`。切换内网构建时，请在独立分支同步调整库路径、匹配头文件和可信摘要，重新编译并核对所需导出，保留两套构建的回归记录。

## 离线复测

在工程目录运行以下命令。复测会更新测试结果文件，提交前请核对差异。

```powershell
Set-Location 01-最新工程
node native/run-regression.cjs
```

| 测试 | 当前基线 |
|---|---|
| [本版回归汇总](01-最新工程/native/regression-results.json) | 基础回归 27 套。另有[解析追踪](01-最新工程/native/parse-trace-results.json)和[流程界面验证](01-最新工程/native/ui-parse-flow-results.json)。HD300 历史实测见 v0.7.0 版本说明 |
| [v0.5.0 汇总](https://github.com/h958661134/pdfkit-smart-fill/blob/v0.5.0/01-最新工程/native/regression-results.json) | 18 套通过，包含原有 12 套、5 套新增专项和 1 套新版界面测试。新增专项共 42 项检查，[Edge 实操](01-最新工程/native/ui-v5-results.json) 10 步，浏览器错误 0 |
| [四项专项](02-预研文档/v0.4.0开发验证.md) | 动作 23 种构造及 6 项检查、必填 6 项、分区 8 页及 5 项检查、补填框 13 项。[Edge 实操](01-最新工程/native/ui-v4-results.json) 14 步，浏览器错误 0 |
| [八项专项](01-最新工程/native/features-results.json) | 89 项检查通过。[浏览器实操](01-最新工程/native/ui-results.json)完成 7 步，另补测跨页同名拒写 6 次、独立域写入 6 项 |
| [快速探测](01-最新工程/native/probe-results.json) | 19 组探测，另拒绝 3 个非法请求 |
| [控件回归](01-最新工程/native/widget-results.json) | 12 组通过，包含拒绝 11 次无效提交及核对 3 次有效写入 |
| [自选导入](01-最新工程/native/import-results.json) | 3 份新生成文档、10 份变体，核对写入 101 格，含手动补填。9 项拒写检查通过 |
| [样张库](01-最新工程/native/verification.json) | 31 份样张中 22 份生成副本，写入 202 格，9 份按预期停写。另有 9 组编辑、6 项保护测试 |

各组数据分开统计，不能推算真实业务准确率。模型协作验证见[独立评测说明](03-内网GLM交接/README.md)。

## 问题同步

请通过 [Issues](https://github.com/h958661134/pdfkit-smart-fill/issues) 记录复现步骤、预期与实际结果、运行库版本和可公开的合成样张编号。不要上传业务 PDF、原始识别 JSON、个人资料、账号凭据或未获准外发的内网源码。
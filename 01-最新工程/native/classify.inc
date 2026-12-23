// v0.7.0 classification. Three things are kept apart and never merged into one label:
//   document type   - what the file declares (AcroForm dictionary, widgets, XFA, signature / encryption)
//   page evidence   - what the analysed page really contains (widgets, static positions, locks)
//   write capability- which entrances are open on that page (native control / static text / manual frame)
// A scan that did not finish is reported as unfinished, never as "none".
J scanForms(Document& doc,int current,bool full);
namespace classify {
struct Acro{bool read=false,dict=false,xfa=false,needAppearances=false;int fields=-1;int sigFlags=0;string why;};
Acro acro(Document& doc){
    Acro a;
    if(!doc.rawTried){
        doc.rawTried=true;
        try{
            doc.rawDoc=make_shared<raw::Doc>(*doc.source);
            if(doc.rawDoc->encrypted)doc.rawWhy="文档加密，字典无法静态读取";
        }catch(const exception& e){doc.rawWhy=string("文件结构无法静态解析：")+e.what();doc.rawDoc=nullptr;}
    }
    if(!doc.rawWhy.empty()||!doc.rawDoc){a.why=doc.rawWhy.empty()?"文件结构无法静态解析":doc.rawWhy;return a;}
    try{
        auto& d=*doc.rawDoc;
        auto root=d.res(d.trailer->d["Root"]);
        auto af=d.at(root,"AcroForm");
        a.read=true;
        if(af&&af->t==raw::tDict){
            a.dict=true;
            auto f=d.at(af,"Fields");
            if(f&&f->t==raw::tArr)a.fields=int(f->a.size());
            a.xfa=af->d.count("XFA")>0;
            auto n=d.at(af,"NeedAppearances");a.needAppearances=n&&n->t==raw::tBool&&n->n!=0;
            auto s=d.at(af,"SigFlags");a.sigFlags=s&&s->t==raw::tNum?int(s->n):0;
        }
    }catch(const exception& e){a.read=false;a.why=string("AcroForm 字典读取失败：")+e.what();}
    return a;
}
string typeLabel(const string& t){
    static const map<string,string> m={{"plain","普通 PDF（无表单字典）"},{"emptyAcroForm","空 AcroForm（仅字典，无控件）"},
        {"native","原生表单"},{"nativeLocked","原生控件存在但不可写"},{"mixed","混合（原生控件 + 静态位置）"},
        {"restricted","受限（签名/加密/页面限制）"},{"xfa","XFA 表单（只预览）"},{"unknown","探测未完成"}};
    return m.count(t)?m.at(t):t;
}
string kindLabel(const string& t){
    static const map<string,string> m={{"native","原生控件页"},{"nativeLocked","控件均不可写"},{"nativeUnresolved","有控件，写入资格未查明"},{"mixed","混合页"},{"static","静态版面页"},
        {"manualOnly","无自动位置（仅手动框选）"},{"restricted","受限页（只读）"},{"unknown","未分析"}};
    return m.count(t)?m.at(t):t;
}
// Page evidence from an analysed page.
J pageFacts(const Page& p,const string& why){
    int widgets=int(p.raw.at("widgets").size()),writable=0,stat=0,lockedWidgets=0,otherLocks=0;
    for(auto& f:p.fields){if(f["method"]=="widget")writable++;else stat++;}
    for(auto& l:p.locks){if(l.contains("widget"))lockedWidgets++;else otherLocks++;}
    // check boxes, combo boxes and filled text fields are offered one by one after an explicit choice: they are native entrances too
    int controls=int(p.controls.size());
    int native=writable+controls,unexplained=max(0,widgets-writable-controls-lockedWidgets);
    string kind;
    if(!why.empty())kind="restricted";
    else if(native>0&&stat>0)kind="mixed";
    else if(native>0)kind="native";
    else if(widgets>0&&stat==0)kind=unexplained==0?"nativeLocked":"nativeUnresolved";
    else if(stat>0)kind="static";
    else if(widgets>0)kind="static";
    else kind="manualOnly";
    J reasons=J::array();
    reasons.push_back("本页读到 "+to_string(widgets)+" 个控件：可自动填的空文本域 "+to_string(writable)+" 个，需逐项确认的控件（复选框、下拉框、已有值替换）"+to_string(controls)+" 个，有保护记录的 "+to_string(lockedWidgets)+" 个");
    if(controls>0&&writable==0)reasons.push_back("本页没有可自动填的空文本域，但有需确认的原生控件，写入入口存在：不是「不可写」");
    if(unexplained>0)reasons.push_back("有 "+to_string(unexplained)+" 个控件既没有写入位置也没有保护记录，原因未查明，不能判为不可写");
    reasons.push_back("本页静态填写位置 "+to_string(stat)+" 个（来自版面线条、空白框、下划线和标签）；"+to_string(otherLocks)+" 处版面保护区");
    if(!why.empty())reasons.push_back("本页限制："+why);
    if(kind=="mixed")reasons.push_back("同一页既有可写原生控件又有静态位置：两类入口并存，静态位置已避开控件范围，互不覆盖");
    if(kind=="nativeLocked")reasons.push_back("本页每个控件都有明确的不可写或保护原因（只读、隐藏、联动、被保护或越界）");
    if(kind=="nativeUnresolved")reasons.push_back("本页有控件，但没有查明哪些可写：按「待确认」处理，不宣称不可写");
    if(kind=="manualOnly")reasons.push_back("本页未发现控件，也没有可靠的自动位置；只能手动框选并确认");
    if(p.raw.value("formDict",false)&&widgets==0)reasons.push_back("文档带 AcroForm 字典，但本页没有控件：按静态页面处理，不是原生控件页");
    return {{"index",p.index},{"kind",kind},{"label",kindLabel(kind)},{"widgets",widgets},{"writableWidgets",writable},{"confirmControls",controls},{"lockedWidgets",lockedWidgets},{"unexplainedWidgets",unexplained},
        {"otherControls",controls},{"staticFields",stat},{"protectedAreas",otherLocks},{"reasons",reasons}};
}
// Document type from the probe result (+ page evidence when a page was analysed).
J document(Document& doc,const J& probe,const J* page){
    int formType=probe.value("formType",FPDF_GetFormType(doc.d));
    string status=probe.value("status",string("unknown"));
    auto a=acro(doc);
    int pages=FPDF_GetPageCount(doc.d);
    int sigs=FPDF_GetSignatureCount(doc.d);bool encrypted=FPDF_GetSecurityHandlerRevision(doc.d)!=-1;
    int widgets=probe.value("widgetCount",0),cand=probe.value("candidateCount",0);
    bool complete=probe.value("complete",false);
    // widget annotations without a form dictionary: only the analysed page is looked at (no page loop on a plain file)
    int orphan=page?(*page).value("widgets",0):0;
    string type,dictState,writableKind;J reasons=J::array();
    bool doneAll=complete&&status!="hit";
    if(formType>=2){type="xfa";reasons.push_back("检测到 XFA（表单类型 "+to_string(formType)+"），XFA 内容不能由本工具读写，只提供预览");}
    else if(!doc.documentRestriction.empty()&&(sigs>0||encrypted)){
        type="restricted";
        if(sigs>0)reasons.push_back("文档含 "+to_string(sigs)+" 个签名");
        if(encrypted)reasons.push_back("文档加密");
        reasons.push_back("签名或加密文档只允许查看，任何写入都会被拒绝");
    }
    else if(status=="unknown"||(!complete&&status!="hit")){type="unknown";reasons.push_back("控件探测未完成（有控件读取失败或扫描被中断），不能判定为无控件，也不能判定为可写");}
    else if(formType==0){
        type="plain";reasons.push_back("文档没有 AcroForm 字典");
        if(orphan>0)reasons.push_back("当前页有 "+to_string(orphan)+" 个控件注解，但没有表单字典，不会被当作表单控件");
        if(!page)reasons.push_back("没有表单字典，快速探测不逐页读取注解；是否有零散控件注解要等整页分析");
    }
    else if(widgets==0&&doneAll){
        type="emptyAcroForm";dictState=a.read?(a.fields<0?"noFieldsEntry":a.fields==0?"emptyFields":"fieldsWithoutControls"):"unreadable";
        reasons.push_back("有 AcroForm 字典"+string(a.read?(a.fields<0?"（未带 Fields 项）":a.fields==0?"（Fields 为空）":"（Fields 列出 "+to_string(a.fields)+" 项，字典并非为空，但页面注解中读不到对应控件）"):"（字典内容未能读取："+a.why+"）")+"；已扫描 "+to_string(probe.value("scanned",0))+" 页，没有读到任何控件");
        reasons.push_back("这不是原生表单：写入只能走静态文字或手动框选");
    }
    else if(status=="hit"){
        type="native";reasons.push_back("已发现可写文本域（第 "+(probe["firstPage"].is_number()?to_string(probe["firstPage"].get<int>()+1):string("?"))+" 页），后面的页没有继续扫描，数量只是下限");
    }
    else if(cand>0){type="native";reasons.push_back("已扫描全部 "+to_string(pages)+" 页：控件 "+to_string(widgets)+" 个，可写空文本域 "+to_string(cand)+" 个");}
    else{
        // fields that need a decision (check box, combo box, filled text) are offered after page analysis: not "locked"
        int confirm=0;
        for(auto& it:probe["reasons"].items())if(it.key()=="nonText"||it.key()=="hasValue")confirm+=it.value().get<int>();
        if(confirm>0){
            type="native";writableKind="confirmOnly";
            reasons.push_back("控件 "+to_string(widgets)+" 个，没有可自动填的空文本域；其中 "+to_string(confirm)+" 个是复选框、下拉框或已有值的文本域，属于需逐项确认的原生控件");
            reasons.push_back("快速探测只统计空文本域，不能据此判为不可写；是否可写以整页分析为准");
        }else{
            type="nativeLocked";reasons.push_back("控件 "+to_string(widgets)+" 个，探测到的每一个都有明确的不可写原因");
        }
        for(auto& it:probe["reasons"].items())reasons.push_back("控件原因 "+it.key()+"："+to_string(it.value().get<int>())+" 个");
    }
    string mixedScope;
    if(page&&(type=="nativeLocked"||type=="emptyAcroForm")&&((*page)["writableWidgets"].get<int>()+(*page)["confirmControls"].get<int>())>0){
        // the page found writable controls that the metadata probe could not count (it only sees empty text fields)
        type=(*page)["staticFields"].get<int>()>0?"mixed":"native";writableKind="confirmOnly";mixedScope=type=="mixed"?"analysedPage":"";
        reasons.push_back("整页分析发现可写或可确认的原生控件，文档类型以页面证据更正");
    }
    if(page&&type=="native"){
        if((*page)["kind"]=="mixed"){type="mixed";mixedScope="analysedPage";reasons.push_back("当前页同时有可写原生控件和静态位置，判定为混合");}
        else if((*page)["kind"]=="static"&&cand>0){type="mixed";mixedScope="acrossPages";reasons.push_back("可写原生控件在其他页，当前页是静态版面：文档按页混合");}
    }
    J mixedPossible=nullptr;
    if(!page&&type=="native")mixedPossible={{"value",false},{"note","快速探测只看控件，不看静态版面；是否同时含静态位置要等整页分析后才能判断，因此此处不判混合"}};
    J ev={{"formType",formType},{"formTypeName",formType==0?"none":formType==1?"AcroForm":formType==2?"XFA full":formType==3?"XFA foreground":"XFA background"},
        {"acroFormDict",formType!=0},{"fieldsEntry",a.fields<0?(a.read&&a.dict?"absent":"unknown"):a.fields==0?"empty":"listed"},{"fieldsListed",a.fields},
        {"xfaEntry",a.xfa},{"needAppearances",a.needAppearances},{"sigFlags",a.sigFlags},{"signatures",sigs},{"encrypted",encrypted},
        {"pageCount",pages},{"pagesScanned",probe.value("scanned",0)},{"controls",widgets},{"writableCandidates",cand},{"orphanWidgetAnnots",orphan},{"probeStatus",status}};
    if(!a.read)ev["acroReadNote"]=a.why;
    string label=typeLabel(type);
    if(type=="emptyAcroForm"&&dictState=="fieldsWithoutControls")label="AcroForm 字典带 Fields 项，但页面没有对应控件（字典并非为空）";
    if(type=="native"&&writableKind=="confirmOnly")label="原生表单（只有需确认的控件）";
    J out={{"type",type},{"label",label},{"dictState",dictState},{"writableKind",writableKind},{"complete",type=="unknown"?false:doneAll||type=="restricted"||type=="xfa"||type=="plain"},
        {"reasons",reasons},{"evidence",ev}};
    if(!mixedScope.empty())out["mixedScope"]=mixedScope;
    if(!mixedPossible.is_null())out["mixedCheck"]=mixedPossible;
    return out;
}
J capability(const string& docType,const J* page,bool restricted){
    J c={{"native",0},{"static",0},{"manual",!restricted},{"restricted",restricted},{"mixed",false},{"writeEntrances",J::array()}};
    if(page){
        c["native"]=(*page)["writableWidgets"].get<int>()+(*page)["confirmControls"].get<int>();c["nativeConfirm"]=(*page)["confirmControls"];c["static"]=(*page)["staticFields"];c["mixed"]=(*page)["kind"]=="mixed";
        if(!restricted){
            if((*page)["writableWidgets"].get<int>()>0)c["writeEntrances"].push_back("原生控件写值（写入 AcroForm 字段值）");
            if((*page)["confirmControls"].get<int>()>0)c["writeEntrances"].push_back("需确认的原生控件（复选框、下拉框、替换已有值；逐项确认后写入）");
            if((*page)["staticFields"].get<int>()>0)c["writeEntrances"].push_back("静态文字（在空白位置新增文字对象）");
            c["writeEntrances"].push_back("手动框选（须确认；不得与控件或已有内容重叠）");
        }
    }
    (void)docType;
    return c;
}
J forPage(Document& doc,const Page& p,const string& why,int current){
    J probe;
    try{probe=scanForms(doc,current,FPDF_GetPageCount(doc.d)<=200);}catch(const exception&){probe={{"status","unknown"},{"complete",false}};}
    J page=pageFacts(p,why);
    J d=document(doc,probe,&page);
    bool restricted=!why.empty();
    return {{"protocol","form-classification/1"},{"document",d},{"page",page},{"capability",capability(d["type"],&page,restricted)},
        {"division",{{"pdfium","读取表单类型、控件注解、文字层与字符框、路径对象、签名与加密状态"},
                     {"cpp","字典/控件/静态位置分类、线条格网与表头恢复、角色与保护判断、写入与回读复检"},
                     {"model","本轮 0 次调用；模型建议只能加复核提示，不能改分类也不能放行"}}}};
}
J forProbe(Document& doc,const J& probe){
    J d=document(doc,probe,nullptr);
    return {{"protocol","form-classification/1"},{"document",d},{"page",nullptr},{"capability",capability(d["type"],nullptr,d["type"]=="restricted"||d["type"]=="xfa")}};
}
}

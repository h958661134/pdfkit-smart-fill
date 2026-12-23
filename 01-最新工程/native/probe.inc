// Metadata-only probe. Candidate counts are hints, never a write permit.
using Clock=chrono::steady_clock;
double elapsedMs(Clock::time_point start){return chrono::duration<double,milli>(Clock::now()-start).count();}
J scanForms(Document& doc,int current,bool full){
    int pages=FPDF_GetPageCount(doc.d),type=FPDF_GetFormType(doc.d);
    check(current>=0&&current<pages,"无效页码");
    // Scope is part of the contract: only empty native text fields count as candidates.
    // Checkboxes, combo boxes, filled values and picture frames need the page-level analysis.
    J out={{"scope","emptyNativeText"},{"pageCount",pages},{"page",current},{"formType",type},{"scanned",0},
           {"status","none"},{"complete",true},{"firstPage",nullptr},{"candidateCount",0},
           {"currentCount",0},{"widgetCount",0},{"byPage",J::object()},
           {"reasons",J::object()},{"types",J::object()}};
    if(!doc.documentRestriction.empty()||type!=1){
        if(!doc.documentRestriction.empty())out["status"]=type==2||type==3?"xfa":"protected";
        return out;
    }
    NameIndex names;
    map<string,int> reasons,types,perPage;
    vector<pair<int,string>> initial;
    int visited=0,total=0,count=0,first=-1;
    bool incomplete=false;
    for(int step=0;step<pages;step++){
        int i=step==0?current:(step<=current?step-1:step);
        doc.page(i);visited++;
        int n=FPDFPage_GetAnnotCount(doc.p);check(n>=0,"无法读取批注列表");
        double width=FPDF_GetPageWidthF(doc.p),height=FPDF_GetPageHeightF(doc.p);
        for(int k=0;k<n;k++){
            auto a=FPDFPage_GetAnnot(doc.p,k);check(a!=nullptr,"无法读取批注");
            if(FPDFAnnot_GetSubtype(a)!=FPDF_ANNOT_WIDGET){FPDFPage_CloseAnnot(a);continue;}
            auto w=readWidget(a,doc.f,k,false);FPDFPage_CloseAnnot(a);
            total++;types[to_string(w.at("fieldType").get<int>())]++;
            string name=w.at("name"),alt=w.at("alternate");
            if(!name.empty())names[name][i]++;
            string code=widgetReason(w,width,height);
            if(code=="unreadable"||code=="valueError"||code=="missingName")incomplete=true;
            if(!doc.restriction.empty())code="pageRestricted";
            if(code.empty()&&(userpdf::reserved(name)||userpdf::reserved(alt)))code="reserved";
            if(!code.empty()){reasons[code]++;continue;}
            initial.emplace_back(i,name);
            if(!full)break;
        }
        doc.closePage();
        if(!full&&!initial.empty())break;
    }
    bool provisional=!full&&!initial.empty();
    for(auto &item:initial){
        auto code=duplicateReason(names,item.second);
        if(!provisional&&!code.empty()){reasons[code]++;continue;}
        count++;perPage[to_string(item.first)]++;
        if(first==-1)first=item.first;
    }
    out["scanned"]=visited;out["widgetCount"]=total;out["candidateCount"]=count;
    if(first>=0)out["firstPage"]=first;
    out["currentCount"]=perPage.count(to_string(current))?perPage.at(to_string(current)):0;
    out["byPage"]=perPage;out["types"]=types;out["reasons"]=reasons;
    out["complete"]=!provisional&&!incomplete;
    out["status"]=provisional?"hit":incomplete?"unknown":count?"candidate":total?"noCandidate":"empty";
    return out;
}
J probeForms(const Bytes& in,int current,bool full){
    auto start=Clock::now();
    try{
        Document doc(in);doc.init(true);
        auto result=scanForms(doc,current,full);
        result["classification"]=classify::forProbe(doc,result);
        result["elapsedMs"]=elapsedMs(start);return result;
    }catch(const exception&){
        return {{"status","unknown"},{"complete",false},{"classification",{{"protocol","form-classification/1"},{"document",{{"type","unknown"},{"label",classify::typeLabel("unknown")},{"complete",false},{"reasons",J::array({"文档无法打开或探测中断，未能判定类型"})}}}}},{"elapsedMs",elapsedMs(start)}};
    }
}
#ifndef PDFKIT_NO_MAIN
// Local benchmark only. The HTTP service does not forward the benchmark mode.
J benchmarkProbe(const Bytes& in,int page,bool full){
    Document doc(in);doc.init(true);auto result=scanForms(doc,page,full);
    auto times=J::array();
    for(int k=0;k<20;k++){
        auto start=Clock::now();auto sample=scanForms(doc,page,full);
        times.push_back(elapsedMs(start));check(result==sample,"重复探测结果不一致");
    }
    PROCESS_MEMORY_COUNTERS mem{};mem.cb=sizeof(mem);
    auto query=reinterpret_cast<BOOL(WINAPI*)(HANDLE,PPROCESS_MEMORY_COUNTERS,DWORD)>(
        GetProcAddress(GetModuleHandleW(L"kernel32.dll"),"K32GetProcessMemoryInfo"));
    if(query&&query(GetCurrentProcess(),&mem,sizeof(mem)))result["peakBytes"]=mem.PeakWorkingSetSize;
    result["warmMs"]=times;return result;
}
#endif

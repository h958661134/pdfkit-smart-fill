// A035 / P006: where a restriction comes from, how far it reaches and why.
// Hard limits are decided here in C++ on every analysis, including the one that precedes a write.
// A model may add review hints (see reviewAdvice) but can never lift, narrow or create a limit.
const vector<string>& bannedWords(){
    static const vector<string> w={"专填","请勿填写","无需填写","不得填写","不得录入","禁止填写","禁止填表","严禁","仅供查阅","须经","需批准","donotfill","donotwrite"};
    return w;
}
const vector<string>& reservedWords(){
    static const vector<string> w={"审核","审批","合计","总计","合共","总收入","总资产","总额","签字","签名","盖章","签章","批示","签署","复核","专用","只读","禁填","approval","signature","donotfill","readonly","total"};
    return w;
}
// A long bracketed remark ("存款（……签署申请表前一天的结余……）") describes how to fill a row; it is not the row's own name.
// Reserved words are matched on the title with such remarks taken out. Short brackets such as "(合计)" and a title that
// consists of nothing else stay untouched, so a real signature / total / approval label keeps its protection.
string withoutRemarks(const string& s){
    static const wstring open=L"(（︵[【﹙「｢﹁︹︷《",close=L")）︶]】﹚」｣﹂︺︸》";
    auto w=wide(s);
    struct Span{size_t a,b;};vector<Span> spans;
    for(size_t i=0;i<w.size();i++){
        if(open.find(w[i])==wstring::npos)continue;
        int depth=0;size_t j=i;
        for(;j<w.size();j++){if(open.find(w[j])!=wstring::npos)depth++;else if(close.find(w[j])!=wstring::npos&&--depth==0)break;}
        if(j>=w.size())j=w.size()-1;// a label cut inside a bracket: the rest is the remark
        spans.push_back({i,j});i=j;
    }
    if(spans.empty())return s;
    size_t outside=0;
    {size_t k=0;for(size_t i=0;i<w.size();i++){while(k<spans.size()&&i>spans[k].b)k++;bool in=k<spans.size()&&i>=spans[k].a;if(!in&&w[i]!=L' '&&w[i]!=0x3000)outside++;}}
    if(outside<2)return s;
    wstring out;size_t k=0;
    for(size_t i=0;i<w.size();i++){
        while(k<spans.size()&&i>spans[k].b)k++;
        if(k<spans.size()&&i==spans[k].a){
            size_t inner=0;for(size_t q=spans[k].a+1;q<spans[k].b;q++)if(w[q]!=L' '&&w[q]!=0x3000)inner++;
            if(inner>=8){i=spans[k].b;continue;}
        }
        out+=w[i];
    }
    return utf8(out);
}
string reservedWord(const string& s){
    auto v=compact(withoutRemarks(s));
    for(auto& w:reservedWords())if(v.find(w)!=string::npos)return w;
    return "";
}
bool reserved(string s){return !reservedWord(s).empty();}
// Rectangle of the glyphs that spell |word| once spaces and punctuation are ignored (the way policy matches).
bool locateWord(Page& p,const string& word,Box& rect){
    string flat;vector<int> owner;
    for(size_t i=0;i<p.glyphs.size();i++){
        auto c=compact(p.glyphs[i].text);
        for(size_t k=0;k<c.size();k++){flat.push_back(c[k]);owner.push_back(int(i));}
    }
    auto at=flat.find(word);if(at==string::npos)return false;
    int first=owner[at],last=owner[at+word.size()-1];
    rect=p.glyphs[size_t(first)].rect;
    for(int i=first;i<=last;i++){
        auto& r=p.glyphs[size_t(i)].rect;
        rect={min(rect.l,r.l),min(rect.b,r.b),max(rect.r,r.r),max(rect.t,r.t)};
    }
    return true;
}
J limitRecord(const string& scope,const string& source,const string& rule,const string& reason,const J& rect,const J& extra=J::object()){
    J out={{"scope",scope},{"source",source},{"rule",rule},{"reason",reason},{"rect",rect},{"hard",true}};
    for(auto& it:extra.items())out[it.key()]=it.value();
    return out;
}
// Page level decision. The returned text is the old user-facing message; |p.limits| carries the evidence.
string policy(Page& p,Document& doc){
    p.limits=J::array();
    string message;
    if(!doc.restriction.empty()){
        p.limits.push_back(limitRecord("page","document",doc.restriction,doc.restriction,nullptr));
        return doc.restriction;
    }
    for(auto& w:bannedWords()){
        Box r;
        if(compact(p.all).find(w)!=string::npos){
            bool found=locateWord(p,w,r);
            p.limits.push_back(limitRecord("page","pageText",w,"页面文字含禁填词",found?r.json():J(nullptr),{{"located",found}}));
            message="检测到禁填或审批限制，本页只读";
        }
    }
    // Annotation text, one annotation at a time so the hit can be traced to its number and rectangle.
    for(auto& a:p.raw["annotations"]){
        string state=a.value("state","text"),text=a.value("text",string());
        int subtype=a.value("subtype",0);
        if(subtype==FPDF_ANNOT_WIDGET||subtype==FPDF_ANNOT_POPUP)continue;
        if(state=="error"){
            p.limits.push_back(limitRecord("page","annotation","unreadable","批注内容无法读取，需人工确认后才能写入",a["rect"],{{"annotation",{{"index",a["index"]},{"state","error"}}}}));
            if(message.empty())message="批注内容无法读取，需人工确认后本页才可写入";
            continue;
        }
        auto v=compact(text);
        for(auto& w:bannedWords())
            if(v.find(w)!=string::npos){
                p.limits.push_back(limitRecord("page","annotation",w,"批注含禁填词",a["rect"],{{"annotation",{{"index",a["index"]},{"state",state}}}}));
                message="检测到禁填或审批限制，本页只读";
            }
    }
    // The old behaviour also matched a word split between page text and annotation text. Keep it (never weaker).
    if(message.empty()){
        auto s=compact(p.all+p.notes);
        for(auto& w:bannedWords())
            if(s.find(w)!=string::npos){
                p.limits.push_back(limitRecord("page","pageText",w,"页面文字与批注合并后含禁填词",nullptr,{{"located",false}}));
                message="检测到禁填或审批限制，本页只读";break;
            }
    }
    return message;
}
// Field level limit: a lock with a traceable source. Page level limits never come from here.
void fieldLimit(Page& p,Box rect,const string& label,const string& source,const string& rule,const string& reason){
    p.lock(rect,label);
    auto& l=p.locks.back();l["scope"]="field";l["source"]=source;l["rule"]=rule;l["reason"]=reason;
    p.limits.push_back(limitRecord("field",source,rule,reason,rect.json(),{{"label",label}}));
}
// Locks created by the layout stage carry no source yet. Name them without changing what they lock.
void completeLimits(Page& p){
    for(auto& l:p.locks){
        if(l.contains("scope"))continue;
        l["scope"]="field";l["source"]="layout";l["rule"]=l.value("label",string());l["reason"]="版面保护区（审批、合计、签署或已有内容）";
        p.limits.push_back(limitRecord("field","layout",l["rule"],l["reason"],l["rect"],{{"label",l["label"]}}));
    }
}
J limitSummary(const Page& p,const string& why){
    int pageN=0,fieldN=0;map<string,int> by;
    for(auto& l:p.limits){(l["scope"]=="page"?pageN:fieldN)++;by[l["scope"].get<string>()+"/"+l["source"].get<string>()]++;}
    return {{"pageLocked",!why.empty()},{"pageLimits",pageN},{"fieldLimits",fieldN},{"bySource",by},
        {"note","整页限制来自禁填词、批注或文档状态；域限制只锁定对应控件或区域。模型建议不能解除任何一项。图片内的提示无法读取，不等于可填。"}};
}
// Model advice is evidence for a human reviewer only. It is echoed with an explicit "no authority" outcome.
J reviewAdvice(const J& q,const Page* p){
    J out={{"received",0},{"authority","none"},{"items",J::array()},
        {"note","模型建议只能追加复核提示；不能放行已锁定项、不能缩小限制范围、不能生成写入授权。"}};
    if(!q.contains("modelAdvice"))return out;
    const auto& list=q.at("modelAdvice");
    check(list.is_array()&&list.size()<=100,"模型建议格式无效");
    for(auto& a:list){
        check(a.is_object(),"模型建议格式无效");
        string target=a.value("target",string()),kind=a.value("advice",string()),note=a.value("note",string());
        bool locked=false;
        if(p&&!target.empty())for(auto& l:p->locks)if(l.value("label",string()).find(target)!=string::npos)locked=true;
        string outcome=kind=="allow"?(locked?"rejected-locked":"ignored-no-authority"):kind=="review"||kind=="deny"?"review-hint":"ignored-unknown";
        out["items"].push_back({{"target",target.substr(0,80)},{"advice",kind.substr(0,16)},{"outcome",outcome},{"locked",locked},{"note",note.substr(0,120)}});
    }
    out["received"]=out["items"].size();return out;
}

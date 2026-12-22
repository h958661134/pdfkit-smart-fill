// Static classification of widget actions (A010).
// Nothing here executes an action, script or submission. Only the /S name of each action dictionary is read.
// URLs, file specifications, script bodies and field lists are never stored (see pdfraw.inc), so they cannot leak.
//
// Why a second reader: PDFium's public API cannot enter action dictionaries. FPDFAnnot_GetValueType reports them,
// but FPDFAnnot_GetLinkedAnnot returns null unless the target is a /Type /Annot dictionary, and
// FPDFAnnot_GetStringValue reads only entries of the annotation itself. pdfraw.inc re-reads the same file as plain
// objects. Each widget is tied to its raw dictionary by page order, annotation index, /Rect and the presence of
// /A, /AA and /Parent as PDFium reports them, and any disagreement yields "unknown".
namespace actions {
constexpr int MAX_DEPTH=8,MAX_NODES=64;
struct Scan{
    J items=J::array();          // {source,type,kind}
    set<string> notes;           // fixed phrases only
    bool incomplete=false;
    int nodes=0;
    set<raw::Obj*> visited;
};
string kindOfType(const string& s){
    if(s=="SubmitForm")return "submit";
    if(s=="ResetForm")return "reset";
    static const set<string> known={"GoTo","GoToR","GoToE","Launch","Thread","URI","Sound","Movie","Hide","Named",
        "SetOCGState","Rendition","Trans","GoTo3DView","JavaScript","ImportData","SetState","NOP"};
    return known.count(s)?"other":"unknown";
}
void unknownItem(Scan& scan,const string& source,const char* note){
    scan.incomplete=true;scan.notes.insert(note);
    scan.items.push_back({{"source",source},{"type",""},{"kind","unknown"}});
}
void walk(raw::Doc& doc,const raw::P& node,const string& source,int depth,Scan& scan){
    if(!node||node->t!=raw::tDict){unknownItem(scan,source,"动作项存在但不是字典");return;}
    if(!scan.visited.insert(node.get()).second){unknownItem(scan,source,"动作链出现循环");return;}
    struct Pop{set<raw::Obj*>& s;raw::Obj* o;~Pop(){s.erase(o);}} pop{scan.visited,node.get()};
    if(++scan.nodes>MAX_NODES||depth>MAX_DEPTH){unknownItem(scan,source,"动作链过深，已停止读取");return;}
    auto s=doc.at(node,"S");string type;
    if(!s||s->t!=raw::tName||s->s.empty()){
        unknownItem(scan,source,"动作缺少可读的类型名");
    }else{
        type=s->s;auto kind=kindOfType(type);
        scan.items.push_back({{"source",source},{"type",kind=="unknown"?string("?"):type},{"kind",kind}});
        if(kind=="unknown")scan.notes.insert("动作类型不在标准列表");
    }
    auto next=doc.at(node,"Next");
    if(!node->d.count("Next"))return;
    if(next&&next->t==raw::tDict)walk(doc,next,source+">Next",depth+1,scan);
    else if(next&&next->t==raw::tArr){
        if(next->a.size()>16)unknownItem(scan,source+">Next","后续动作数量过多");
        for(size_t i=0;i<next->a.size()&&i<16;i++)walk(doc,doc.res(next->a[i]),source+">Next["+to_string(i)+"]",depth+1,scan);
    }else unknownItem(scan,source+">Next","后续动作 /Next 无法读取");
}
void triggers(raw::Doc& doc,const raw::P& owner,const string& prefix,Scan& scan){
    if(!owner->d.count("AA"))return;
    auto aa=doc.at(owner,"AA");
    if(!aa||aa->t!=raw::tDict){unknownItem(scan,prefix+"AA","AA 存在但不是字典");return;}
    // Standard additional-action keys of widgets (annotation and field triggers). No other key is a trigger.
    static const char* keys[]={"E","X","D","U","Fo","Bl","PO","PC","PV","PI","K","F","V","C"};
    for(auto k:keys)if(aa->d.count(k))walk(doc,doc.at(aa,k),prefix+"AA."+k,0,scan);
}
J summarize(Scan& scan){
    bool submit=false,reset=false,other=false,unknown=false;
    set<string> types;
    for(auto& i:scan.items){
        string k=i["kind"];
        if(k=="submit")submit=true;else if(k=="reset")reset=true;else if(k=="other")other=true;else unknown=true;
        if(i["type"]!=""&&i["type"]!="?")types.insert(i["type"].get<string>());
    }
    // A known submit or reset is reported even when another branch could not be read. "none" needs a clean read.
    string kind=submit?"submit":reset?"reset":(unknown||scan.incomplete)?"unknown":other?"other":"none";
    return {{"kind",kind},{"types",types},{"items",scan.items},{"incomplete",scan.incomplete},
        {"notes",scan.notes},{"executed",false},{"reader","C++ 静态读取 + PDFium 键核对"}};
}
J unknown(const string& why){
    return {{"kind","unknown"},{"types",J::array()},{"items",J::array()},{"incomplete",true},
        {"notes",J::array({why})},{"executed",false},{"reader","C++ 静态读取 + PDFium 键核对"}};
}
// Raw annotation dictionaries of one page, or null with the reason recorded on the document.
struct PageView{raw::Doc* doc=nullptr;vector<raw::P> annots;string why;};
PageView view(Document& doc,int page){
    PageView v;
    if(!doc.rawTried){
        doc.rawTried=true;
        try{
            if(!doc.source)raw::fail("缺少原始字节");
            doc.rawDoc=make_shared<raw::Doc>(*doc.source);
            if(doc.rawDoc->encrypted)doc.rawWhy="文档加密，动作字典无法静态读取";
        }catch(const exception& e){doc.rawWhy=string("文件结构无法静态解析：")+e.what();doc.rawDoc=nullptr;}
    }
    if(!doc.rawWhy.empty()||!doc.rawDoc){v.why=doc.rawWhy.empty()?"文件结构无法静态解析":doc.rawWhy;return v;}
    try{
        auto p=doc.rawDoc->page(page);
        if(!p){v.why="找不到对应页面对象";return v;}
        v.doc=doc.rawDoc.get();v.annots=doc.rawDoc->annots(p);
    }catch(const exception& e){v.why=string("页面结构无法静态解析：")+e.what();}
    return v;
}
bool sameCoord(double a,double b){return abs(a-b)<.02;}
J read(PageView& v,int index,FPDF_ANNOTATION widget,const FS_RECTF& rect){
    if(!v.doc)return unknown(v.why);
    try{
        if(index<0||size_t(index)>=v.annots.size())return unknown("PDFium 控件序号与原始批注列表不一致");
        auto node=v.annots[size_t(index)];auto& doc=*v.doc;
        // tie the raw dictionary to the PDFium widget before trusting it
        auto st=doc.at(node,"Subtype");
        if(!st||st->t!=raw::tName||st->s!="Widget")return unknown("原始批注不是控件，无法对应");
        auto r=doc.at(node,"Rect");
        if(!r||r->t!=raw::tArr||r->a.size()!=4)return unknown("原始 Rect 无法读取");
        double c[4];
        for(int i=0;i<4;i++){auto n=doc.res(r->a[size_t(i)]);if(!n||n->t!=raw::tNum)return unknown("原始 Rect 无法读取");c[i]=n->n;}
        if(!sameCoord(min(c[0],c[2]),rect.left)||!sameCoord(max(c[0],c[2]),rect.right)||!sameCoord(min(c[1],c[3]),rect.bottom)||!sameCoord(max(c[1],c[3]),rect.top))
            return unknown("原始 Rect 与 PDFium 控件不一致，无法对应");
        for(auto k:{"A","AA","Parent"})
            if(bool(FPDFAnnot_HasKey(widget,k))!=node->d.count(k)>0)return unknown("原始键与 PDFium 读到的键不一致，无法对应");
        Scan scan;
        if(node->d.count("A"))walk(doc,doc.at(node,"A"),"A",0,scan);
        triggers(doc,node,"",scan);
        auto cur=node;
        for(int level=1;level<=8;level++){
            if(!cur->d.count("Parent"))break;
            auto parent=doc.at(cur,"Parent");
            if(!parent||parent->t!=raw::tDict){unknownItem(scan,"Parent","父级字段无法读取");break;}
            if(!scan.visited.insert(parent.get()).second){unknownItem(scan,"Parent","字段层级出现循环");break;}
            triggers(doc,parent,"Parent"+to_string(level)+".",scan);
            cur=parent;
            if(level==8&&cur->d.count("Parent"))unknownItem(scan,"Parent","字段层级超过 8 层");
        }
        return summarize(scan);
    }catch(const exception& e){return unknown(string("读取失败：")+e.what());}
}
string label(const J& a){
    string k=a.value("kind","unknown");
    return k=="submit"?"提交表单动作":k=="reset"?"重置表单动作":k=="other"?"其他动作":k=="unknown"?"动作无法确定":"";
}
// Widgets read without an action result (e.g. before analysis) are treated as undeterminable, never as safe.
string kindOf(const J& w){return w.contains("action")&&w["action"].is_object()?w["action"].value("kind","unknown"):"unknown";}
string suffix(const J& w){auto k=kindOf(w);if(k=="none")return "";auto s=label(w.contains("action")?w["action"]:J::object());return s.empty()?" · 动作无法确定":" · "+s;}
} // namespace actions

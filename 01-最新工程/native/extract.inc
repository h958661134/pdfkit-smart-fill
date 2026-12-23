struct Glyph{Box rect;double y;string text;};
struct Edge{double x,y,X,Y;};
struct Cell{Box rect;int r,c,rs,cs;string text;};
struct Page{
    int index;double width,height;
    J controls=J::array(),raw=J::object(),fields=J::array(),locks=J::array(),columns=J::array(),seq=J::array(),grid=J::array();
    vector<Glyph> glyphs,runs;
    vector<Edge> lines;
    vector<Box> boxes,colors;
    vector<Cell> cells;
    int n=0,m=0,depth=0,maxPairs=0,merged=0;
    bool parallel=false,nested=false;
    J limits=J::array();
    string all,notes;
    string inside(Box rect) const{
        string text;
        for(auto& g:glyphs)if(rect.has(g.rect.x(),g.rect.y(),.05))text+=g.text;
        return text;
    }
    Cell& at(int i,int j){
        for(auto& c:cells)if(i>=c.r&&i<c.r+c.rs&&j>=c.c&&j<c.c+c.cs)return c;
        throw runtime_error("表格未闭合");
    }
    void lock(Box rect,string label){locks.push_back({{"rect",rect.json()},{"label",label},{"page",index},{"writable",false}});}
    void add(Box rect,string label,string key,string id="",string section="",int row=0){
        if(id.empty())id="p"+to_string(index+1)+"f"+to_string(fields.size()+1);
        fields.push_back({{"id",id},{"page",index},{"rect",rect.json()},{"label",label},{"key",key},{"section",section},{"row",row},
            {"records",J::array()},{"span",{1,1}},{"example",""}});
    }
};
string annotText(FPDF_ANNOTATION a,FPDF_FORMHANDLE f,int type,bool* ok=nullptr){
    if(ok)*ok=false;
    auto read=[&](void* buf,unsigned long n)->unsigned long{
        if(type==0)return FPDFAnnot_GetFormFieldName(f,a,static_cast<FPDF_WCHAR*>(buf),n);
        if(type==3)return FPDFAnnot_GetFormFieldAlternateName(f,a,static_cast<FPDF_WCHAR*>(buf),n);
        if(type==1)return FPDFAnnot_GetFormFieldValue(f,a,static_cast<FPDF_WCHAR*>(buf),n);
        return FPDFAnnot_GetStringValue(a,"Contents",static_cast<FPDF_WCHAR*>(buf),n);
    };
    auto len=read(nullptr,0);if(len<2||len>131072||len%2)return "";
    wstring s(len/2,L'\0');if(read(s.data(),len)!=len||s.back()!=0)return {};
    s.resize(len/2-1);if(s.find(L'\0')!=wstring::npos)return {};
    if(ok)*ok=true;return utf8(s);
}
#include "validate.inc"
#include "widget.inc"
#include "choice.inc"
#include "action.inc"
void readGlyphs(Page& a,FPDF_PAGE p){
    auto tp=FPDFText_LoadPage(p);check(tp,"文字层读取失败");
    int count=FPDFText_CountChars(tp);check(count>=0&&count<=30000,"字符数量超限");
    for(int i=0;i<count;i++){
        auto cp=FPDFText_GetUnicode(tp,i);
        if(cp<32||cp>65535)continue;
        Box b;double x,y;
        if(!FPDFText_GetCharBox(tp,i,&b.l,&b.r,&b.b,&b.t)||!FPDFText_GetCharOrigin(tp,i,&x,&y))continue;
        string t=utf8(wstring(1,(wchar_t)cp));
        char font[256]={};int flags=0;unsigned r=0,g=0,blue=0,alpha=0;
        FPDFText_GetFontInfo(tp,i,font,sizeof(font)-1,&flags);
        FPDFText_GetFillColor(tp,i,&r,&g,&blue,&alpha);
        char color[16];snprintf(color,sizeof(color),"#%02x%02x%02x",r&255,g&255,blue&255);
        a.raw["styles"].push_back({{"char",t},{"font",font},{"pt",FPDFText_GetFontSize(tp,i)},{"flags",flags},{"color",color}});
        a.raw["glyphs"].push_back({{"text",t},{"rect",b.json()},{"baseline",y}});
        if(t==" ")continue;
        a.all+=t;a.glyphs.push_back({b,y,t});
        if(!a.runs.empty()&&abs(a.runs.back().y-y)<1.3&&b.l-a.runs.back().rect.r<6&&b.l>=a.runs.back().rect.l){
            auto& u=a.runs.back();u.text+=t;u.rect.r=max(u.rect.r,b.r);u.rect.t=max(u.rect.t,b.t);u.rect.b=min(u.rect.b,b.b);
        }else a.runs.push_back({b,y,t});
    }
    FPDFText_ClosePage(tp);
    for(auto& v:a.runs)a.raw["runs"].push_back({{"text",v.text},{"rect",v.rect.json()},{"baseline",v.y}});
}
void paths(Page& a,FPDF_PAGE p){
    int count=FPDFPage_CountObjects(p);check(count<=20000,"对象过多");
    for(int i=0;i<count;i++){
        auto obj=FPDFPage_GetObject(p,i);int type=FPDFPageObj_GetType(obj);
        if(type<2||type>5)continue;
        auto b=bounds(obj);
        if(type==5)a.nested=true;
        int fill=0,stroke=0;
        if(type==2)FPDFPath_GetDrawMode(obj,&fill,&stroke);
        a.raw["shapes"].push_back({{"kind",type==3?"图像":type==4?"渐变":type==5?"嵌套对象":fill?"填色路径":"路径"},
            {"rect",b.json()},{"fill",bool(fill)},{"stroke",bool(stroke)}});
        if(fill)a.colors.push_back(b);
        if(!stroke)continue;
        FS_MATRIX mat{};check(FPDFPageObj_GetMatrix(obj,&mat),"路径矩阵无效");
        int n=FPDFPath_CountSegments(obj);
        double x=0,y=0,firstX=0,firstY=0,l=1e7,r=-1e7,t=-1e7,bottom=1e7;
        auto edge=[&](double X,double Y){
            check(a.lines.size()<30000,"路径过多");
            if(abs(x-X)+abs(y-Y)>.05){
                a.lines.push_back({x,y,X,Y});
                a.raw["segments"].push_back(J::array({J::array({x,y}),J::array({X,Y})}));
            }
        };
        for(int k=0;k<n;k++){
            auto seg=FPDFPath_GetPathSegment(obj,k);float u,v;
            if(!seg||!FPDFPathSegment_GetPoint(seg,&u,&v))continue;
            double X=mat.a*u+mat.c*v+mat.e,Y=mat.b*u+mat.d*v+mat.f;
            l=min(l,X);r=max(r,X);bottom=min(bottom,Y);t=max(t,Y);
            int kind=FPDFPathSegment_GetType(seg);
            if(kind==FPDF_SEGMENT_MOVETO){firstX=X;firstY=Y;}
            if(kind==FPDF_SEGMENT_LINETO)edge(X,Y);
            x=X;y=Y;if(FPDFPathSegment_GetClose(seg))edge(firstX,firstY);
        }
        if(n>=4&&r-l>5&&t-bottom>5)a.boxes.push_back({l,bottom,r,t});
    }
}
Page extract(Document& doc,int idx){
    Page a{};a.index=idx;auto p=doc.p;
    a.width=FPDF_GetPageWidthF(p);a.height=FPDF_GetPageHeightF(p);
    check(a.width>0&&a.height>0&&a.width*a.height<=5000000,"页面尺寸超限");
    auto& raw=a.raw;
    raw={{"bounds",{0,0,a.width,a.height}},{"carrier","static"},{"formDict",doc.f!=nullptr},{"signatures",FPDF_GetSignatureCount(doc.d)},{"encrypted",FPDF_GetSecurityHandlerRevision(doc.d)!=-1}};
    for(auto k:{"glyphs","runs","styles","widgets","shapes","annotations","segments"})raw[k]=J::array();
    readGlyphs(a,p);paths(a,p);
    set<string> names;
    actions::PageView rawView;
    if(doc.imported)rawView=actions::view(doc,idx);
    for(int i=0;i<FPDFPage_GetAnnotCount(p);i++){
        auto an=FPDFPage_GetAnnot(p,i);if(!an)continue;
        FS_RECTF r{};FPDFAnnot_GetRect(an,&r);Box b{r.left,r.bottom,r.right,r.top};
        if(doc.f&&FPDFAnnot_GetSubtype(an)==FPDF_ANNOT_WIDGET){
            auto widget=readWidget(an,doc.f,i,true);
            if(doc.imported){readChoice(widget,doc.f,an);widget["action"]=actions::read(rawView,i,an,r);}
            if(!doc.imported)check(widget["valueState"]!="error"&&widget["name"]!=""&&names.insert(widget["name"].get<string>()).second,"控件信息异常或名称重复");
            raw["widgets"].push_back(std::move(widget));
        }else{
            bool readOK=false;auto text=annotText(an,doc.f,2,&readOK);
            if(doc.imported||!text.empty()){
                a.notes+=text;
                // P006: absent (no /Contents), empty and unreadable are three different states.
                bool keyed=FPDFAnnot_HasKey(an,"Contents");auto vt=keyed?FPDFAnnot_GetValueType(an,"Contents"):FPDF_OBJECT_UNKNOWN;
    bool typed=!keyed||vt==FPDF_OBJECT_STRING||vt==FPDF_OBJECT_NAME;
    string state=!keyed?"absent":!readOK||!typed?"error":text.empty()?"empty":"text";
                raw["annotations"].push_back({{"index",i},{"subtype",FPDFAnnot_GetSubtype(an)},{"rect",b.json()},{"text",text},{"state",state}});
            }
        }
        FPDFPage_CloseAnnot(an);
    }
    // The carrier names what this page really has: a form dictionary without controls is still a static page.
    if(!raw["widgets"].empty())raw["carrier"]="native";
    return a;
}

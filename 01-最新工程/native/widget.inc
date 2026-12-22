// Widget metadata is shared by preview, write preflight and the lightweight probe.
using NameIndex=map<string,map<int,int>>;
J readWidget(FPDF_ANNOTATION a,FPDF_FORMHANDLE f,int index,bool readValue){
    FS_RECTF r{};bool rectOK=FPDFAnnot_GetRect(a,&r);
    bool nameOK=false;auto name=annotText(a,f,0,&nameOK);
    int type=FPDFAnnot_GetFormFieldType(f,a);
    float size=0;FPDFAnnot_GetFontSize(f,a,&size);
    string state="notText",value;
    if(type==FPDF_FORMFIELD_TEXTFIELD){
        auto len=FPDFAnnot_GetFormFieldValue(f,a,nullptr,0);
        if(len<2||len%2||len>131072)state="error";
        else{
            state=len==2?"empty":"present";
            if(readValue){
                bool ok=false;value=annotText(a,f,1,&ok);
                if(!ok||value.empty()!=(len==2))state="error";
            }
        }
    }
    J out={{"name",name},{"nameOK",nameOK},{"alternate",annotText(a,f,3)},
        {"value",value},{"valueState",state},{"rectOK",rectOK},{"rect",Box{r.left,r.bottom,r.right,r.top}.json()},
        {"fieldType",type},{"fieldFlags",FPDFAnnot_GetFormFieldFlags(f,a)},
        {"annotationFlags",FPDFAnnot_GetFlags(a)},{"fontSize",size},{"index",index}};
    validate::props(out);return out;
}
string widgetReason(const J& w,double width,double height){
    int type=w.at("fieldType"),flags=w.at("fieldFlags"),ann=w.at("annotationFlags");
    if(type<=0)return "unreadable";
    if(type!=FPDF_FORMFIELD_TEXTFIELD)return "nonText";
    if(flags<0||ann<0||!w.at("rectOK").get<bool>())return "unreadable";
    if(ann&(FPDF_ANNOT_FLAG_HIDDEN|FPDF_ANNOT_FLAG_INVISIBLE|FPDF_ANNOT_FLAG_NOVIEW))return "hidden";
    if((flags&FPDF_FORMFLAG_READONLY)||(ann&(FPDF_ANNOT_FLAG_READONLY|FPDF_ANNOT_FLAG_LOCKED)))return "readOnly";
    if(flags&(FPDF_FORMFLAG_TEXT_PASSWORD|(1<<20)|(1<<24)))return "special";
    if(w.at("valueState")=="error")return "valueError";
    if(w.at("valueState")!="empty")return "hasValue";
    if(!w.at("nameOK").get<bool>()||w.at("name")=="")return "missingName";
    auto b=box(w.at("rect"));
    if(!(b.l>=0&&b.b>=0&&b.r<=width+.01&&b.t<=height+.01&&b.r-b.l>=10&&b.t-b.b>=8))return "bounds";
    return "";
}
string duplicateReason(const NameIndex& index,const string& name){
    if(name.empty())return "";
    auto it=index.find(name);
    if(it==index.end())return "unreadable";
    if(it->second.size()>1)return "sharedPages";
    if(it->second.begin()->second>1)return "samePage";
    return "";
}
string widgetMessage(const string& code){
    static const map<string,string> messages={{"unreadable","控件信息读取异常"},{"nonText","非文本控件"},
    {"hidden","隐藏控件"},{"readOnly","只读或锁定控件"},{"special","密码或特殊文本域"},{"valueError","字段值读取异常"},
    {"hasValue","已有填写值"},{"missingName","字段名称缺失"},{"bounds","控件越界或过小"},
    {"samePage","本页同名控件"},{"sharedPages","跨页联动控件"},{"occupied","位置已有内容"},{"reserved","保护区"}};
    return messages.at(code);
}
void indexNames(Document& doc){
    if(doc.namesReady)return;
    const int old=doc.pageIndex;
    for(int i=0;i<FPDF_GetPageCount(doc.d);i++){
        doc.page(i);int n=FPDFPage_GetAnnotCount(doc.p);check(n>=0,"批注列表读取失败");
        for(int j=0;j<n;j++){
            auto a=FPDFPage_GetAnnot(doc.p,j);check(a!=nullptr,"批注读取异常");
            if(FPDFAnnot_GetSubtype(a)==FPDF_ANNOT_WIDGET){
                auto name=annotText(a,doc.f,0);if(!name.empty())doc.occurrences[name][i]++;
            }
            FPDFPage_CloseAnnot(a);
        }
    }
    doc.page(old);doc.namesReady=true;
}
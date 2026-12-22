// Choice metadata is only loaded during full analysis, never in the fast probe.
template<class Fn> bool choiceString(Fn fn,string& result){
    auto len=fn(nullptr,0);if(len<2||len>32768||len%2)return false;
    wstring tmp(len/2,L'\0');
    if(fn(reinterpret_cast<FPDF_WCHAR*>(tmp.data()),len)!=len||tmp.back())return false;
    tmp.pop_back();if(tmp.find(L'\0')!=wstring::npos)return false;
    result=utf8(tmp);return true;
}
void readChoice(J& w,FPDF_FORMHANDLE form,FPDF_ANNOTATION a){
    int t=w.at("fieldType");
    if(t==FPDF_FORMFIELD_CHECKBOX||t==FPDF_FORMFIELD_RADIOBUTTON){
        string v;
        w["checked"]=bool(FPDFAnnot_IsChecked(form,a));
        w["controlIndex"]=FPDFAnnot_GetFormControlIndex(form,a);
        w["controlCount"]=FPDFAnnot_GetFormControlCount(form,a);
        w["choiceOK"]=choiceString([&](FPDF_WCHAR* buf,unsigned long n){
            return FPDFAnnot_GetFormFieldExportValue(form,a,buf,n);
        },v)&&!v.empty()&&v!="Off";
        w["exportValue"]=v;
    }else if(t==FPDF_FORMFIELD_COMBOBOX||t==FPDF_FORMFIELD_LISTBOX){
        int count=FPDFAnnot_GetOptionCount(form,a);
        J opts=J::array(),selected=J::array();
        bool ok=count>0&&count<=2048;
        size_t total=0;
        for(int i=0;ok&&i<count;i++){
            string text;ok=choiceString([&](FPDF_WCHAR* buf,unsigned long n){
                return FPDFAnnot_GetOptionLabel(form,a,i,buf,n);
            },text);
            if(!ok||(total+=text.size())>262144){ok=false;break;}
            bool active=FPDFAnnot_IsOptionSelected(form,a,i);
            opts.push_back({{"index",i},{"label",text},{"selected",active}});
            if(active)selected.push_back(i);
        }
        bool read=false;w["value"]=annotText(a,form,1,&read);
        w["options"]=opts;w["selectedIndices"]=selected;w["optionCount"]=count;
        w["choiceOK"]=ok&&(t==FPDF_FORMFIELD_LISTBOX||(read&&selected.size()<=1));
    }
}
void writeControl(Document& doc,J& w){
    auto a=FPDFPage_GetAnnot(doc.p,w.at("widgetIndex").get<int>());
    check(a,"控件失效");
    try{
        string kind=w.value("control",string("text"));
        if(kind=="check"){
            auto b=box(w.at("rect"));
            check(bool(FPDFAnnot_IsChecked(doc.f,a))==w.at("expected").get<bool>(),"勾选状态已经变化");
            check(FORM_SetFocusedAnnot(doc.f,a),"复选框无法聚焦");
            // PDFium button handlers may return false even when the action was applied.
            // Dispatch exactly one complete click and read back the resulting state.
            FORM_OnLButtonDown(doc.f,doc.p,0,b.x(),b.y());
            FORM_OnLButtonUp(doc.f,doc.p,0,b.x(),b.y());
            FORM_ForceToKillFocus(doc.f);
            check(bool(FPDFAnnot_IsChecked(doc.f,a))==w.at("checked").get<bool>(),"勾选状态未生效");
        }else{
            check(FORM_SetFocusedAnnot(doc.f,a),"原生控件无法聚焦");
            if(kind=="combo"){
                check(FORM_SetIndexSelected(doc.f,doc.p,w.at("selectedIndex").get<int>(),true),"无法选中下拉项");
                check(FORM_ForceToKillFocus(doc.f),"下拉框提交失败");
                w["submittedValue"]=annotText(a,doc.f,1);
                check(w.at("submittedValue")!="","下拉框未提交有效值");
            }else{
                if(kind=="replace"){
                    check(annotText(a,doc.f,1)==w.at("expected")&&FORM_SelectAllText(doc.f,doc.p),"无法确认或选中原有值");
                }
                auto s=wide(w["text"].get<string>());
                FORM_ReplaceSelection(doc.f,doc.p,reinterpret_cast<FPDF_WIDESTRING>(s.c_str()));
                check(FORM_ForceToKillFocus(doc.f)&&annotText(a,doc.f,1)==w["text"],"控件值被截断或无法提交");
            }
        }
        w.erase("expected");
    }catch(...){FPDFPage_CloseAnnot(a);throw;}
    FPDFPage_CloseAnnot(a);
}
string verifyControl(Document& re,FPDF_ANNOTATION a,const J& w){
    J value={{"fieldType",FPDFAnnot_GetFormFieldType(re.f,a)}};
    readChoice(value,re.f,a);
    if(w.value("control",string())=="check"){
        check(value.at("checked")==w.at("checked")&&value.at("exportValue")==w.at("exportValue"),"重开勾选状态或导出值不符");
        return value.at("checked").get<bool>()?value.at("exportValue").get<string>():"Off";
    }
    if(w.value("control",string())=="combo"){
        check(value.at("selectedIndices")==J::array({w.at("selectedIndex")})&&
            value.at("value")==w.at("submittedValue"),"重开选项或提交值不符");
        return value.at("options").at(w.at("selectedIndex").get<size_t>()).at("label").get<string>();
    }
    return annotText(a,re.f,1);
}

// A023: typed field properties (required / multiline) and validation items.
// Pure reading of PDFium field flags. Nothing here writes, and nothing here blocks saving a draft copy.
namespace validate{
string kindName(int type){
    switch(type){
        case FPDF_FORMFIELD_TEXTFIELD:return "text";case FPDF_FORMFIELD_CHECKBOX:return "check";
        case FPDF_FORMFIELD_COMBOBOX:return "combo";case FPDF_FORMFIELD_RADIOBUTTON:return "radio";
        case FPDF_FORMFIELD_LISTBOX:return "list";case FPDF_FORMFIELD_PUSHBUTTON:return "button";
        case FPDF_FORMFIELD_SIGNATURE:return "signature";default:return "other";
    }
}
// Properties derived from the raw flag word. Flags < 0 mean PDFium could not read them: never treated as "not required".
void props(J& w){
    int flags=w.at("fieldFlags"),type=w.at("fieldType");
    bool ok=flags>=0&&type>0;
    w["props"]={{"readable",ok},{"kind",kindName(type)},
        {"required",ok?J(bool(flags&FPDF_FORMFLAG_REQUIRED)):J(nullptr)},
        {"multiline",ok&&type==FPDF_FORMFIELD_TEXTFIELD?J(bool(flags&FPDF_FORMFLAG_TEXT_MULTILINE)):J(nullptr)}};
}
// state: filled | missing | unreadable | unsupported | notApplicable | optional
J item(const J& w,int page){
    const auto& p=w.at("props");string kind=p.at("kind"),state,reason;
    bool required=p.at("required")==true;
    if(!p.at("readable")){state="unreadable";reason="字段标志无法读取，不能认定为非必填";}
    else if(kind=="button"||kind=="signature"){state="notApplicable";reason="按钮或签名域不做填写校验";}
    else if(kind=="radio"||kind=="list"||kind=="other"){state="unsupported";reason="该控件类型暂不校验必填";}
    else if(kind=="text"){
        auto v=w.at("valueState");
        if(v=="error"){state="unreadable";reason="字段值读取异常";}
        else if(v=="present"){state="filled";}
        else{state="missing";}
    }else if(kind=="check"){
        if(!w.value("choiceOK",false)){state="unreadable";reason="勾选项导出值无法读取";}
        else state=w.at("checked")==true?"filled":"missing";
    }else{
        if(!w.value("choiceOK",false)){state="unreadable";reason="下拉选项无法读取";}
        else state=!w.at("selectedIndices").empty()||w.at("value")!=""?"filled":"missing";
    }
    if(p.at("readable")&&!required&&(state=="filled"||state=="missing"))state="optional";
    J out={{"page",page},{"widgetIndex",w.at("index")},{"name",w.at("name")},{"label",w.at("alternate")==""?w.at("name"):w.at("alternate")},
        {"rect",w.at("rect")},{"kind",kind},{"required",p.at("required")},{"multiline",p.at("multiline")},
        {"state",state},{"edited",false}};
    if(!reason.empty())out["reason"]=reason;
    if(kind=="text"&&p.at("multiline")==true)out["multilineNote"]="多行属性仅作识别，原生多行排版写入未实现，按单行校验";
    return out;
}
// Only widgets that carry a required flag, an unreadable flag word or the multiline property are listed.
bool listed(const J& it){return it.at("required")!=false||it.at("multiline")==true||it.at("state")=="unreadable";}
J page(const J& widgets,int pageIndex,const map<int,J>* edits=nullptr){
    J items=J::array();
    for(auto& w:widgets){
        auto it=item(w,pageIndex);
        if(edits){
            auto e=edits->find(w.at("index").get<int>());
            if(e!=edits->end()&&it.at("state")!="unreadable"&&it.at("state")!="unsupported"&&it.at("state")!="notApplicable"){
                it["before"]=it.at("state");it["edited"]=true;
                it["state"]=e->second.at("filled")==true?(it.at("required")==false?"optional":"filled"):(it.at("required")==false?"optional":"missing");
            }
        }
        if(listed(it))items.push_back(std::move(it));
    }
    return items;
}
J summary(const J& pages,int totalPages,bool afterEdits){
    int required=0,missing=0,unreadable=0,unsupported=0,multiline=0;J items=J::array(),list=J::array();
    for(auto& [key,pg]:pages.items())for(auto& it:pg){
        items.push_back(it);
        if(it.at("required")==true){required++;if(it.at("state")=="missing")missing++;}
        if(it.at("state")=="unreadable")unreadable++;
        if(it.at("required")==true&&it.at("state")=="unsupported")unsupported++;
        if(it.at("multiline")==true)multiline++;
    }
    for(auto& [key,pg]:pages.items())list.push_back(stoi(key));
    return {{"scope","analysedPages"},{"afterEdits",afterEdits},{"pageCount",totalPages},{"analysedPages",list},{"unanalysedPages",totalPages-int(list.size())},{"complete",int(list.size())==totalPages},{"items",items},
        {"requiredCount",required},{"missingRequired",missing},{"unreadable",unreadable},{"unsupportedRequired",unsupported},
        {"multilineCount",multiline},
        {"note","仅覆盖已分析页；未分析页的必填项未检查，不代表通过。缺项不阻止保存草稿副本。"}};
}
} // namespace validate

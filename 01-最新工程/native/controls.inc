// These controls never participate in automatic filling. Every operation
// must carry both the source state and the user's explicit new selection.
bool offerControl(Page& p,const J& w,const string& duplicate,bool protectedArea){
    string kind;int type=w.at("fieldType");
    if(type==FPDF_FORMFIELD_TEXTFIELD&&w.at("valueState")=="present")kind="replace";
    else if(type==FPDF_FORMFIELD_CHECKBOX&&w.value("choiceOK",false)&&w.at("controlCount")==1)kind="check";
    else if(type==FPDF_FORMFIELD_COMBOBOX&&w.value("choiceOK",false))kind="combo";
    else return false;
    // A click or selection on a control with any (or undeterminable) action could trigger it inside PDFium.
    if(kind!="replace"&&actions::kindOf(w)!="none")return false;
    if(!duplicate.empty()||protectedArea||p.controls.size()>=500)return false;
    auto b=box(w.at("rect"));
    J test=w;test["fieldType"]=FPDF_FORMFIELD_TEXTFIELD;test["valueState"]="empty";
    if(!widgetReason(test,p.width,p.height).empty()||occupied(p,b))return false;
    for(auto& other:p.raw["widgets"])
        if(other["index"]!=w["index"]&&b.hits(box(other["rect"])))return false;
    J f={{"method","widget"},{"control",kind},{"key",""},{"section",""},{"row",0},{"page",p.index},
        {"label",w.at("alternate")==""?w.at("name"):w.at("alternate")},{"rect",w.at("rect")},
        {"widgetIndex",w.at("index")},{"id","p"+to_string(p.index)+"_c"+to_string(w.at("index").get<int>())}};
    if(kind=="check"){f["expected"]=w.at("checked");f["exportValue"]=w.at("exportValue");}
    else if(kind=="combo"){
        if(w.at("selectedIndices").empty()&&w.at("value")!="")return false;
        f["options"]=w.at("options");f["currentValue"]=w.at("value");
        f["expected"]=w.at("selectedIndices").empty()?J(-1):w.at("selectedIndices").at(0);
    }else f["expected"]=w.at("value");
    p.controls.push_back(std::move(f));return true;
}
string controlInput(J& f,const J& input){
    check(input.is_object(),"请先确认原生控件操作：控件必须提交含原值与确认标记的操作");
    check(input.contains("kind")&&input["kind"]==f["control"],"控件操作类型与识别结果不符");
    check(input.contains("confirmed")&&input["confirmed"]==true,"请先确认原生控件操作");
    check(input.contains("expected")&&input["expected"]==f.at("expected"),"控件原值已变化，请重新核对");
    check(input.contains("value"),"缺少控件新值");
    auto v=input["value"];check(v!=f["expected"],"控件值没有变化");
    if(f["control"]=="replace"){
        check(v.is_string(),"替换内容须为文本");return v.get<string>();
    }
    if(f["control"]=="check"){
        check(v.is_boolean(),"勾选值无效");f["checked"]=v;
        return v.get<bool>()?f["exportValue"].get<string>():"Off";
    }
    check(v.is_number_integer()&&v>=0&&v<f["options"].size(),"选项索引无效");
    f["selectedIndex"]=v;auto label=f["options"].at(v.get<size_t>()).at("label").get<string>();
    check(!label.empty(),"不支持空白选项");f.erase("options");return label;
}

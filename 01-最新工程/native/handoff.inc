// Local review packet for synthetic PDFs. Never include values, widget names,
// free text, paths or document bytes. This is not a write instruction.
J reviewPacket(const vector<Page>& pages,const string& task,const string& why,bool known){
    J j={{"task",task},{"reason",why},{"status","pending"},{"sent",false}};
    if(!known)return j;
    j["version"]="gap-v1";
    j["coordinates"]="PDF pt, bottom left, page index starts at 0";
    j["pages"]=J::array();
    const set<string> allow={"人员信息","登记信息","姓名","年龄","通讯地址","手机号码","工作单位","电子邮箱","登记日期",
        "费用明细","序号","品名","数量","金额","单价","合计","审批专用","审核意见"};
    for(auto& p:pages){
        J evidence=J::array();
        auto add=[&](string kind,J rect,string label=""){
            J item={{"id","p"+to_string(p.index)+"e"+to_string(evidence.size())},{"kind",kind},{"rect",rect}};
            if(!label.empty())item["label"]=label;
            evidence.push_back(item);
        };
        for(auto& t:p.runs)if(allow.count(t.text))add("label",t.rect.json(),t.text);
        if(task=="layout"||task=="ocr"){
            for(auto& s:p.raw.at("shapes"))add(s.at("kind").get<string>(),s.at("rect"));
        }else{
            for(auto& c:p.cells)if(c.text.empty())add("emptyCell",c.rect.json());
        }
        j["pages"].push_back({{"page",p.index},{"bounds",p.raw.at("bounds")},{"evidence",evidence}});
    }
    return j;
}


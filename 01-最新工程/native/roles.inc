// P025/A026 helpers. Role definitions are business rules: only headings listed in `roles` (layout.inc) bind a person.
// "委托人/代理人" is deliberately NOT mapped to the applicant: a role that is not defined never gets a person key.
string lowerAscii(string s){for(auto& c:s)if(c>='A'&&c<='Z')c=char(c+32);return s;}
string roleKind(const string& heading){
    if(heading=="审批人"||heading=="申请人"||heading=="人员信息")return heading=="申请人"?"person":"";
    if(!roles.count(heading))return "";
    auto r=roles.at(heading);return r=="person"||r=="other"?r:"";
}
string nameRoleKind(string s){
    s=lowerAscii(s);
    for(auto w:{"emergency","紧急","共同","cosigner","coapplicant","recipient","收件","guardian","监护"})if(s.find(w)!=string::npos)return "other";
    for(auto w:{"applicant","申请人","主申请","principal"})if(s.find(w)!=string::npos)return "person";
    return "";
}
// After all fields are built: same label with and without a recognised heading must not silently bind the applicant,
// and a field whose own zone has no heading never borrows one across a left/right split.
void bindGuards(Page& p){
    map<string,pair<int,int>> seen;// label -> (headed, unheaded)
    auto headed=[&](const J& f){return f.contains("roleEvidence")&&!f["roleEvidence"]["role"].get<string>().empty();};
    for(auto& f:p.fields){
        if(f["method"]=="grid"||f["method"]=="manual"||!f.contains("roleEvidence"))continue;
        string label=f["label"];if(label.empty()||label.rfind("空白位置",0)==0)continue;
        (headed(f)?seen[label].first:seen[label].second)++;
    }
    for(auto& f:p.fields){
        if(!f.contains("roleEvidence")||f["method"]=="grid"||f["method"]=="manual")continue;
        string key=f["key"];if(key.rfind("person.",0)!=0)continue;
        if(f["roleEvidence"].contains("undefinedRole")){
            f["key"]="";f["review"]=true;f["keySource"]="undefinedRole";
            f["bindNote"]="上方标题「"+f["roleEvidence"]["undefinedRole"]["text"].get<string>()+"」没有业务定义的角色映射，不等同于申请人，清空并询问用户";
            continue;
        }
        if(headed(f))continue;
        auto s=seen[f["label"].get<string>()];
        bool crossed=f["roleEvidence"].value("crossZoneBlocked",false);
        if(s.first>0||crossed){
            f["key"]="";f["review"]=true;f["keySource"]="noHeading";
            f["bindNote"]=crossed?"左右并列区块：本栏没有自己的标题，禁止跨区借用对栏标题，不自动绑定申请人"
                                 :"缺少角色标题：同名字段在其他区块有标题，本处不自动绑定申请人";
        }
    }
}

// Every explicit role source is read on its own: block heading, label, field name, alternate name. If two sources name
// different kinds (applicant vs other person) the key is not filled; the note says which sources disagree.
string roleClash(const string& heading,const string& label,const vector<pair<string,string>>& names){
    vector<pair<string,string>> kinds;
    auto add=[&](const string& src,const string& kind,const string& text){if(!kind.empty())kinds.push_back({src+"「"+text+"」",kind});};
    add("区块标题",roleKind(heading),heading);
    add("标签",nameRoleKind(label),label);
    for(auto& n:names)add(n.first,nameRoleKind(n.second),n.second);
    set<string> distinct;for(auto& k:kinds)distinct.insert(k.second);
    if(distinct.size()<2)return "";
    string note="角色来源矛盾：";
    for(auto& k:kinds)note+=k.first+"="+(k.second=="person"?"申请人":"其他人")+"；";
    return note+"清空并询问用户";
}

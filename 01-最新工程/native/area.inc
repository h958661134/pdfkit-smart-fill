// Candidate geometry in PDF page space. Keep the winning bound with the accepted field.
template<class Propose,class Intersects>
void freeAreas(Page& p,Propose propose,Intersects intersects){
    auto offer=[&](const Glyph& t,int peers,const string& role){
        auto r=t.rect;
        Box b{r.r+3,r.y()-9,r.r+165,r.y()+9};
        string by="cap";double boundary=b.r;
        auto clip=[&](double end,string why,double x){
            if(end<b.r){b.r=end;by=why;boundary=x;}
        };
        clip(p.width-8,"page",p.width);
        for(auto& u:p.runs)if(u.rect.l>r.r&&abs(u.rect.y()-r.y())<9)
            clip(u.rect.l-3,"text",u.rect.l);
        // A Widget border must not turn the gap before the Widget into a second field.
        if(intersects(b))return;
        auto split=[&](double x,double lo,double hi){
            if(x>r.r&&lo<b.t&&hi>b.b)clip(x-3,"divider",x);
        };
        for(auto s:p.lines)if(abs(s.x-s.X)<.65&&abs(s.y-s.Y)>6)
            split(min(s.x,s.X),min(s.y,s.Y),max(s.y,s.Y));
        for(auto a:p.colors)if(a.r-a.l<=2&&a.t-a.b>6)split(a.l,a.b,a.t);
        if(b.r-b.l<=30)return;
        if(peers){
            auto c=context(p,b);
            if(c.label!=t.text||c.role!=role)return;
        }
        auto old=p.fields.size();
        propose(b,peers?"aligned":"label");
        if(p.fields.size()>old)p.fields.back()["areaEvidence"]={{"rule",peers?"aligned":"label"},
            {"sourceRect",r.json()},{"rightBy",by},{"boundaryX",boundary},{"pairedRows",peers}};
    };
    for(auto& t:p.runs){
        auto s=wide(t.text);
        if(!s.empty()&&(s.back()==L':'||s.back()==L'：')&&!keyOf(t.text).empty())offer(t,0,"");
    }
    // No punctuation: require a single explicit two-person header and matching bare labels.
    if(!p.raw["widgets"].empty()||!p.lines.empty()||!p.boxes.empty()||p.runs.size()>300)return;
    const Glyph *left=nullptr,*right=nullptr;
    for(auto& t:p.runs){
        if(t.text=="申请人"||t.text=="申请人资料"){if(left)return;left=&t;}
        else if(t.text=="紧急联系人"){if(right)return;right=&t;}
        else if(isHeading(t.text)||undefinedRole(t.text))return;
    }
    if(!left||!right||abs(left->rect.y()-right->rect.y())>4||right->rect.l-left->rect.l<160)return;
    vector<pair<const Glyph*,const Glyph*>> rows;
    set<string> labels;
    for(auto& t:p.runs){
        if(abs(t.rect.l-left->rect.l)>3||t.rect.y()>=left->rect.y())continue;
        if(t.text!="姓名"&&t.text!="年龄"&&t.text!="手机号码"&&t.text!="邮箱"&&t.text!="单位")continue;
        const Glyph* peer=nullptr;
        for(auto& u:p.runs){
            if(&u==&t||abs(u.rect.y()-t.rect.y())>=9)continue;
            if(peer||t.text!=u.text||abs(u.rect.l-right->rect.l)>3||abs(u.rect.y()-t.rect.y())>3)return;
            peer=&u;
        }
        if(!peer||!labels.insert(t.text).second)return;
        rows.push_back({&t,peer});
    }
    if(rows.size()<3)return;
    sort(rows.begin(),rows.end(),[](auto a,auto b){return a.first->rect.y()>b.first->rect.y();});
    double y=left->rect.y();
    for(auto row:rows){
        double gap=y-row.first->rect.y();if(gap<22||gap>90)return;
        y=row.first->rect.y();
    }
    for(auto row:rows){
        offer(*row.first,int(rows.size()),left->text);
        offer(*row.second,int(rows.size()),right->text);
    }
}

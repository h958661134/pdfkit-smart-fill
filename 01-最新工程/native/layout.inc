
// A label dictionary is intentionally finite. Unresolved semantics are surfaced, not guessed.
using Dict=map<string,string>;
struct Unresolved {string task,reason;};
void expect(bool ok,string reason,string task="layout"){if(!ok)throw Unresolved{task,reason};}
const Dict roles={{"申请人资料","person"},{"主申请人","person"},{"学员信息","person"},{"寄件人信息","person"},
    {"共同申请人","other"},{"紧急联系人","other"},{"收件人信息","other"},{"登记信息","system"},
    {"课程安排","event"},{"审批专用","protected"}};
const Dict attrs={{"姓名","name"},{"年龄","age"},{"出生日期","birthday"},{"手机号码","phone"},{"电话","phone"},
    {"联系电话","phone"},{"电子邮箱","email"},{"工作单位","org"},{"职务","role"},{"通讯地址","address"},
    {"收件地址","address"},{"寄件地址","address"},{"邮编","postal"},{"邮政编码","postal"}};
const Dict labels={
    {"访客姓名","person.name"},{"本人姓名","person.name"},{"收件人","person.name"},{"参会人姓名","person.name"},
    {"预约人","person.name"},{"申请人","person.name"},{"员工姓名","person.name"},{"手机号码","person.phone"},
    {"本人电话","person.phone"},{"收件电话","person.phone"},{"联系电话","person.phone"},{"办公电话","person.phone"},
    {"电子邮箱","person.email"},{"工作邮箱","person.email"},{"所在单位","person.org"},{"工作单位","person.org"},
    {"职务","person.role"},{"岗位","person.role"},{"收件地址","person.address"},{"通讯地址","person.address"},
    {"邮政编码","person.postal"},{"紧急联系人","other.name"},{"联系人电话","other.phone"},
    {"会议名称","event.title"},{"会议主题","event.title"},{"办事事由","event.title"},{"课程名称","event.title"},
    {"到访日期","event.date"},{"会议日期","event.date"},{"起始日期","event.date"},{"课程日期","event.date"},
    {"到访时间","event.start"},{"开始时间","event.start"},{"结束时间","event.end"},{"返回日期","event.until"},
    {"拜访地点","event.place"},{"会议地点","event.place"},{"外出地点","event.place"},{"上课地点","event.place"},
    {"登记日期","system.date"},{"申请日期","system.date"},{"提交日期","system.date"},{"更新日期","system.date"},
    {"提交时间","system.time"},{"本地时区","system.zone"},{"界面语言","system.language"},{"操作系统","system.os"},
    {"系统版本","system.version"},{"处理器架构","system.arch"}};
const Dict expense={{"品名","item"},{"单价","price"},{"数量","qty"},{"金额","amount"}};
bool digits(const string& s){return !s.empty()&&s.size()<=4&&s.find_first_not_of("0123456789")==string::npos;}

// Reconstruct cells from the PDF's own stroked edges. Never load a fixture answer file.
void grid(Page& p){
    set<int> xs,ys;
    for(auto e:p.lines){
        if(abs(e.x-e.X)<.2&&abs(e.y-e.Y)>5)xs.insert(lround(e.x));
        if(abs(e.y-e.Y)<.2&&abs(e.x-e.X)>5)ys.insert(lround(e.y));
    }
    vector<int>x(xs.begin(),xs.end()),y(ys.rbegin(),ys.rend());
    p.m=int(x.size())-1;p.n=int(y.size())-1;
    expect(p.m>0&&p.m<=16&&p.n>0&&p.n<=50,"网格边界不足或过密");
    auto edge=[&](bool vertical,int pos,int lo,int hi){
        for(auto s:p.lines){
            if(vertical){swap(s.x,s.y);swap(s.X,s.Y);}
            if(abs(s.y-pos)<.6&&abs(s.Y-pos)<.6&&min(s.x,s.X)<=lo+.6&&max(s.x,s.X)>=hi-.6)return true;
        }return false;
    };
    auto v=[&](int i,int j){return edge(true,x[j],y[i+1],y[i]);};
    auto h=[&](int i,int j){return edge(false,y[i],x[j],x[j+1]);};
    set<pair<int,int>> taken;
    for(int i=0;i<p.n;++i)for(int j=0;j<p.m;++j){
        if(taken.count({i,j}))continue;
        int r=i+1,c=j+1;
        while(c<p.m&&!v(i,c))++c;
        while(r<p.n&&!h(r,j))++r;
        for(int a=i;a<r;a++)for(int b=j;b<c;b++){
            expect(v(a,b)==(b==j)&&h(a,b)==(a==i)&&v(a,c)&&h(r,b)&&taken.emplace(a,b).second,"存在缺边或非矩形组合格");
        }
        Box rect{double(x[j]),double(y[r]),double(x[c]),double(y[i])};
        auto t=p.inside(rect);
        p.cells.push_back({rect,i,j,r-i,c-j,t});
        p.grid.push_back({{"r",i},{"c",j},{"rs",r-i},{"cs",c-j},{"rect",rect.json()},{"text",t}});
    }
}
void bindCell(Page& p,Cell& c,const string& label,const string& key,string section=""){
    expect(c.text.empty(),"目标已有内容","protected");
    string id="p"+to_string(p.index+1)+"-r"+to_string(c.r+1)+"-c"+to_string(c.c+1);
    p.add(c.rect,label,key,id,section,c.r+1);
    p.fields.back()["span"]={c.rs,c.cs};
}
void pairs(Page& p){
    vector<Cell*> scope;
    set<string> keys;
    p.parallel=p.m>=4;
    for(int i=0;i<p.n;i++){
        vector<Cell*> cells;
        for(auto& c:p.cells)if(c.r==i){expect(c.rs==1,"标签跨行，需要版面关联");cells.push_back(&c);}
        if(p.parallel&&(!cells.empty()&&cells[0]->cs>1)){
            scope=cells;
            set<string> seen;
            for(auto c:cells)expect(roles.count(c->text)&&seen.insert(c->text).second,"分区标题无法确定人物角色，整份停写","semantic");
            continue;
        }
        expect(cells.size()%2==0,"标签与空框无法成对");
        int count=0;
        for(size_t j=0;j<cells.size();j+=2){
            auto& l=*cells[j];auto& b=*cells[j+1];string section,role,key;
            if(p.parallel){
                for(auto h:scope)if(l.c>=h->c&&b.c+b.cs<=h->c+h->cs)section=h->text;
                expect(!section.empty(),"字段跨越分区，需要判断标签归属","association");
                role=roles.at(section);
            }
            if(role=="protected"||l.text=="审批签字"||!b.text.empty()){p.lock(b.rect,section+l.text);continue;}
            expect(!l.text.empty(),"无法确定填写框对应的标签","association");
            if(role=="person"||role=="other"){
                expect(attrs.count(l.text),"字段别名待确认","semantic");key=role+"."+attrs.at(l.text);
            }else{
                expect(labels.count(l.text),"未知字段语义","semantic");key=labels.at(l.text);
                expect(role.empty()||key.find(role+".")==0,"分区和字段来源冲突","semantic");
            }
            expect(keys.insert(key).second,"同一分区存在重名字段","association");
            bindCell(p,b,l.text,key,section);p.fields.back()["labelRect"]=l.rect.json();count++;
        }
        p.maxPairs=max(p.maxPairs,count);
    }
}
void detail(Page& p,const J& records,int& expectedRow){
    int first=0;while(first<p.n&&!digits(p.at(first,0).text))first++;
    expect(first>0&&first<p.n,"缺少可确认的行号或标题");
    p.depth=first;
    set<string> names;
    for(int j=0;j<p.m;j++){
        string key;
        for(int i=0;i<first;i++){auto& c=p.at(i,j);if(c.r==i)key+=(key.empty()?"":"/")+c.text;}
        p.columns.push_back(key);
    }
    for(string key:p.columns)expect(!key.empty()&&names.insert(key).second,"列名重复或缺失，整份停写","semantic");
    Dict agenda={{"事项","title"},{"开始时间","start"},{"结束时间","end"},{"地点","place"}};
    for(int i=first;i<p.n;i++){
        auto& idx=p.at(i,0);
        if(!digits(idx.text)){
            expect(idx.text=="审核意见"&&idx.cs==p.m,"未知尾行","protected");p.lock(idx.rect,idx.text);continue;
        }
        int seq=stoi(idx.text);
        expect(seq==expectedRow++,"行号不连续，禁止错行续填");p.seq.push_back(seq);
        for(int j=1;j<p.m;j++){
            auto& c=p.at(i,j);
            if(i!=c.r)continue;
            expect(c.cs==1&&c.r+c.rs<=p.n,"数据格跨列");
            if(c.rs>1)p.merged++;
            string key=p.columns[j],label=key;
            if(agenda.count(key))key="agenda."+to_string(seq-1)+"."+agenda[key];
            bindCell(p,c,label,key);
            auto& f=p.fields.back();set<string> vals;
            for(int k=seq;k<seq+c.rs;k++){
                f["records"].push_back(k);
                if(k<=int(records.size())){
                    expect(records[k-1].contains(key),"本地记录缺少对应列","semantic");
                    vals.insert(records[k-1][key].get<string>());
                }
            }
            expect(vals.size()<2,"合并格内的部门值冲突，整表停止","protected");
            if(!vals.empty())f["example"]=*vals.begin();
        }
    }
    for(auto& c:p.cells)if(c.r<first&&(c.rs>1||c.cs>1))p.merged++;
}


void safety(Page& p){
    expect(p.notes.empty(),"存在批注限制，需授权确认："+p.notes,"protected");
    for(auto t:{"专填","请勿填写","无需填写","不得填写","不得录入","禁止填写","禁止填表","严禁","仅供查阅","须经","需批准"})
        expect(p.all.find(t)==string::npos,"检测到填写限制，需确认权限","protected");
    expect(!p.nested,"嵌套图形需另行检查","protected");
    expect(!p.glyphs.empty()||!p.raw["widgets"].empty(),"缺少文字层，需 OCR 后重新判断","ocr");
}
void basic(Page& p,const J& q){
    bool native=p.raw["carrier"]=="native";
    vector<pair<Box,string>> todo;
    if(native){
        for(auto& w:p.raw["widgets"]){
            Box b=box(w["rect"]);string id=w["name"];
            if(w["fieldType"]!=6||(w["fieldFlags"].get<int>()&(1|4096|8192|(1<<24)))||(w["annotationFlags"].get<int>()&227)){
                p.lock(b,"只读控件");continue;
            }
            expect(w["value"]==""&&w["fontSize"]>=8&&w["fontSize"]<=12,"原生域已有内容或字号不适用","protected");
            todo.emplace_back(b,id);
        }
    }else for(Box b:p.boxes)todo.emplace_back(b,"");
    vector<Glyph> headers;
    for(auto& t:p.runs)if(expense.count(t.text))headers.push_back(t);
    sort(headers.begin(),headers.end(),[](auto& x,auto& y){return x.rect.y()>y.rect.y();});
    if(headers.empty()){
        set<string> seen;
        for(auto& [b,id]:todo){
            string label,section;double lx=-1,sy=1e9;
            for(auto& t:p.runs){
                if(t.rect.r<b.l&&t.rect.r>lx&&b.l-t.rect.r<110&&t.rect.y()<b.t&&t.rect.y()>b.b){
                    label=t.text;lx=t.rect.r;
                }
                if((t.text=="申请人"||t.text=="紧急联系人"||t.text=="审批人")&&t.rect.y()>b.t&&t.rect.y()<sy){
                    section=t.text;sy=t.rect.y();
                }
            }
            if(section=="审批人"){p.lock(b,section);continue;}
            expect(!section.empty()&&(label=="姓名"||label=="电话"),"角色或字段需模型判断","association");
            string key=(section=="申请人"?string("applicant."):string("emergencyContact."))+attrs.at(label);
            expect(seen.insert(key).second,"人员字段重复","association");
            p.add(b,label,key,id,section);
        }
        expect(!seen.empty(),"无法建立字段绑定","association");return;
    }
    bool replay=q.contains("visual");
    expect(headers.size()==(replay?12:4),"表头数量或含义待确认","semantic");
    double top=headers[0].rect.y();
    headers.resize(4);
    sort(headers.begin(),headers.end(),[](auto& x,auto& y){return x.rect.x()<y.rect.x();});
    set<string> names;
    for(auto& t:headers){
        expect(abs(t.rect.y()-top)<6&&names.insert(t.text).second,"表头不唯一","semantic");
        for(auto& u:p.runs)if(u.text.find("（")==0&&u.rect.l>t.rect.r&&u.rect.l-t.rect.r<14&&abs(u.y-t.y)<2){
            expect(u.text=="（元）"||u.text=="（件）","单位未匹配","semantic");t.rect.r=u.rect.r;
        }
    }
    vector<double> centers;
    for(auto& u:headers)centers.push_back(u.rect.x());
    auto add=[&](int j,int row,Box b,string id,bool centered){
        auto label=headers[j].text;
        p.add(b,label,"records[]."+expense.at(label),id,"费用明细",row);
        if(centered)p.fields.back()["anchorX"]=centers[j];
    };
    if(!todo.empty()){
        sort(todo.begin(),todo.end(),[](auto& x,auto& y){return x.first.y()==y.first.y()?x.first.l<y.first.l:x.first.y()>y.first.y();});
        int k=0;
        for(auto& [b,id]:todo){
            if(b.y()>=top-8)continue;
            if(b.l<centers.front()&&b.r>centers.back()){p.lock(b,"合计");continue;}
            int j=k%4;
            expect(centers[j]>b.l&&centers[j]<b.r,"单元格列边界不匹配");
            add(j,k/4+1,b,id,false);++k;
        }
        expect(k>0&&k%4==0,"数据行不完整");return;
    }
    vector<Box> rows;
    if(replay){
        auto& v=q.at("visual");expect(v.size()==3&&v[0]["id"]=="A","回放区域不匹配","protected");
        for(int i=0;i<4;i++)expect(v[0]["labels"][i]==headers[i].text,"回放标题不匹配","protected");
        for(auto b:p.colors)if(b.r-b.l>300&&b.t<top)rows.push_back(b);
        sort(rows.begin(),rows.end(),[](auto a,auto b){return a.y()>b.y();});
        expect(rows.size()==3&&rows.size()==v[0]["rowCentersY"].size(),"底纹数量不符","protected");
        for(int k=0;k<3;k++)expect(abs(rows[k].y()-(p.height-v[0]["rowCentersY"][k].get<double>()*.9))<2,"视觉建议偏离实际底纹","protected");
    }else{
        vector<Glyph> marks;
        for(auto& u:p.runs)if(digits(u.text)&&u.rect.x()<centers[0]&&u.rect.y()<top)marks.push_back(u);
        sort(marks.begin(),marks.end(),[](auto& x,auto& y){return x.y>y.y;});
        double left=0,right=p.width;
        for(auto& s:p.lines)if(abs(s.y-s.Y)<.3&&s.x<centers[0]&&s.X>centers[3]){left=s.x;right=s.X;break;}
        for(auto& t:marks){
            expect(stoi(t.text)==int(rows.size())+1,"行号不连续");
            double y=t.rect.y();rows.push_back({left,y-11,right,y+11});
        }
    }
    expect(!rows.empty(),"无法确认空白行位置，建议版面模型判断");
    for(int i=0;i<int(rows.size());i++)for(int j=0;j<4;j++){
        auto b=rows[i];
        if(j>0)b.l=(centers[j]+centers[j-1])/2;
        if(j<3)b.r=(centers[j]+centers[j+1])/2;
        if(replay){if(i>=2)continue;b.b+=2;b.t-=2;}
        add(j,i+1,b,"",true);
    }
}


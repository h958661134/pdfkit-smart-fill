// v0.7.0 structure stage. Runs at the end of analyse(), so every write re-derives (and re-enforces) the same decisions.
// Evidence only: ruling lines, header text, row titles, sub-labels. No file name, no coordinate, no sample id.
namespace structure {
bool anyWord(const string& s,initializer_list<const char*> ws){
    auto v=compact(s);for(auto w:ws)if(v.find(w)!=string::npos)return true;return false;
}
bool applicantWord(const string& s){return anyWord(s,{"申请者","申请人","本人","主申请","投保人","applicant"});}
bool memberWord(const string& s){return anyWord(s,{"家庭成员","家属","亲属","成员","共同申请","familymember"});}
bool englishWord(const string& s){return anyWord(s,{"英文","english","拼音","pinyin"});}
bool segmentWord(const string& s){auto v=compact(s);return v=="日"||v=="月"||v=="年"||v=="day"||v=="month"||v=="year"||v=="dd"||v=="mm"||v=="yyyy"||v=="yy";}
// "(甲)" style marker: a bracketed single character
bool marker(const string& s){
    auto w=foldWide(wide(s));wstring t;for(auto c:w)if(c!=L' ')t+=c;
    return t.size()==3&&t[0]==L'('&&t[2]==L')';
}
bool bracketPair(const string& s){
    auto w=foldWide(wide(s));wstring t;for(auto c:w)if(c!=L' '&&c!=0x3000)t+=c;
    return t.size()>=2&&t.front()==L'('&&t.back()==L')'&&t.find_first_not_of(L"()")==wstring::npos;
}
bool boxGlyph(const string& s){
    auto w=wide(s);if(w.empty())return false;
    for(auto c:w)if(!(c==0xF0A8||c==0xF06F||c==0xF0A3||c==0xF071||c==0xF0FE||c==0xF0FD||c==0x2610||c==0x25A1||c==0x25FB||c==0x274F||c==0x2751||c==0x25A2||c==0x2B1C||c==0x25AB))return false;
    return true;
}
bool hasBoxGlyph(const Page& p,Box b){
    for(auto& g:p.glyphs)if(b.has(g.rect.x(),g.rect.y(),.1)&&boxGlyph(g.text))return true;
    return false;
}
string cellText(const Page& p,Box b){
    string t;for(auto& g:p.glyphs)if(b.has(g.rect.x(),g.rect.y(),.1))t+=g.text;return t;
}
Box shrink(Box b,double d){return {b.l+d,b.b+d,b.r-d,b.t-d};}
int fieldIn(const Page& p,Box cell){
    int best=-1;double area=0;
    for(size_t i=0;i<p.fields.size();i++){
        auto& f=p.fields[i];if(f["method"]=="widget")continue;
        Box b=box(f["rect"]);
        if(!cell.has(b.x(),b.y(),-1.5))continue;
        double a=(min(b.r,cell.r)-max(b.l,cell.l))*(min(b.t,cell.t)-max(b.b,cell.b));
        if(a>area){area=a;best=int(i);}
    }
    return best;
}
struct Col{int c0,c1;string text;int role;Box r;};// role 0 applicant, 1.. family
struct Stats{int removed=0,added=0,relabelled=0,locked=0,gutters=0,headerCells=0,segments=0,markers=0,parens=0,columns=0,columnLocks=0,boxes=0,titleCells=0,rowLocks=0,dateSegments=0,tickOverlap=0,squares=0,released=0;};
string joinChain(const vector<string>& c){string s;for(auto& x:c){if(!s.empty())s+=" · ";s+=x;}return s;}

class Builder{
public:
    Page& p;const Raster& img;lattice::Result R;Stats st;J tables=J::array();J colList=J::array();J notes=J::array();set<string> ids;
    vector<int> drop;map<int,J> meta;J boxReport=J::object();
    Builder(Page& page,const Raster& im):p(page),img(im),R(lattice::build(page)){for(auto& f:p.fields)ids.insert(f["id"].get<string>());}
    string newId(){
        for(int i=int(p.fields.size());;i++){string id="p"+to_string(p.index)+"_t"+to_string(i);if(!ids.count(id)){ids.insert(id);return id;}}
    }
    void describe(J& f,const J& s,const string& status,const string& reason){
        f["structure"]=s;f["status"]=status;f["statusReason"]=reason;
        if(status!="editable")f["review"]=true;
    }
    int addField(Box b,const string& label,const string& key,const string& section,const string& method,const J& s,const string& status,const string& reason){
        if(b.r-b.l<8||b.t-b.b<8||b.l<0||b.b<0||b.r>p.width||b.t>p.height||p.fields.size()>=500)return -1;
        if(occupied(p,b)||!blank(img,b))return -1;
        p.add(b,label,key,newId(),section,0);
        auto& f=p.fields.back();f["method"]=method;f["span"]={1,1};f["keySource"]=key.empty()?"none":"structure";
        describe(f,s,status,reason);st.added++;return int(p.fields.size())-1;
    }
    // A word-match lock made from a text fragment near an empty cell of a member table is withdrawn when the row's own title
    // (the whole title chain, long remarks aside) names nothing reserved. The title decides, the fragment does not.
    void releaseLabelLocks(Box area){
        for(int k=int(p.locks.size())-1;k>=0;k--){
            auto& l=p.locks[size_t(k)];
            if(l.value("source",string())!="label"||l.contains("widget"))continue;
            Box b=box(l["rect"]);
            if(!area.has(b.x(),b.y(),-1.5)&&!b.has(area.x(),area.y(),-1.5))continue;
            for(int q=int(p.limits.size())-1;q>=0;q--){
                auto& r=p.limits[size_t(q)];
                if(r.value("source",string())=="label"&&r["rect"]==l["rect"]){p.limits.erase(size_t(q));break;}
            }
            p.locks.erase(size_t(k));st.released++;
        }
    }
    void lockCell(Box b,const string& label,const string& rule,const string& reason){
        for(auto& l:p.locks){Box o=box(l["rect"]);if(o.has(b.x(),b.y(),-1.5)||b.has(o.x(),o.y(),-1.5)){return;}}
        // an existing field under it is withdrawn so it can never be written
        for(size_t i=0;i<p.fields.size();i++){
            if(p.fields[i]["method"]=="widget")continue;
            Box f=box(p.fields[i]["rect"]);if(b.has(f.x(),f.y(),-1.5))drop.push_back(int(i));
        }
        fieldLimit(p,b,"保护区 · "+label,"structure",rule,reason);st.locked++;
    }
    void commitDrops(){
        sort(drop.begin(),drop.end());drop.erase(unique(drop.begin(),drop.end()),drop.end());
        for(auto it=drop.rbegin();it!=drop.rend();++it){p.fields.erase(p.fields.begin()+*it);st.removed++;}
        drop.clear();
    }
    // narrow empty columns between blocks are not input positions
    set<int> gutterCells(){
        set<int> out;
        map<pair<int,pair<int,int>>,vector<int>> col;// table,(c0,c1)
        for(int i=0;i<int(R.cells.size());i++){
            auto& c=R.cells[size_t(i)];
            if(!c.empty||c.r.r-c.r.l>=18)continue;
            col[{c.table,{c.c0,c.c1}}].push_back(i);
        }
        for(auto& kv:col)if(kv.second.size()>=3)for(int i:kv.second)out.insert(i);
        return out;
    }
    void table(int ti){
        auto& T=R.tables[size_t(ti)];
        if(T.rows<1||T.cols<1)return;
        vector<vector<int>> m(size_t(T.rows),vector<int>(size_t(T.cols),-1));
        for(int i:T.cells){auto& c=R.cells[size_t(i)];for(int r=c.r0;r<=c.r1&&r<T.rows;r++)for(int k=c.c0;k<=c.c1&&k<T.cols;k++)m[size_t(r)][size_t(k)]=i;}
        // member header: the first rows that carry applicant / member words in at least two different cells
        vector<Col> heads;int headerRow=-1;
        for(int r=0;r<min(T.rows,4)&&heads.empty();r++){
            vector<Col> row;set<int> seen;
            for(int k=0;k<T.cols;k++){
                int i=m[size_t(r)][size_t(k)];if(i<0||seen.count(i))continue;seen.insert(i);
                auto& c=R.cells[size_t(i)];
                if(c.empty||wide(compact(c.text)).size()>10)continue;
                bool a=applicantWord(c.text),f=memberWord(c.text);
                if(a||f)row.push_back({c.c0,c.c1,c.text,a?0:1,c.r});
            }
            if(row.size()>=2){heads=row;headerRow=r;}
        }
        // side-by-side blocks (headers start in the first column, labels and inputs alternate inside each block) belong to the pair rules
        bool sideBySide=!heads.empty()&&heads.front().c0<=0;
        if(sideBySide){heads.clear();headerRow=-1;}
        J tj={{"index",ti},{"rect",T.r.json()},{"rows",T.rows},{"cols",T.cols},{"cells",T.cells.size()},{"members",J::array()}};
        if(!heads.empty()){
            sort(heads.begin(),heads.end(),[](const Col& a,const Col& b){return a.c0<b.c0;});
            int fam=0;for(auto& h:heads){if(h.role!=0)h.role=++fam;}
            for(auto& h:heads)tj["members"].push_back({{"index",h.role},{"header",h.text},{"rect",h.r.json()},{"cols",{h.c0,h.c1}}});
            tj["headerRow"]=headerRow;
            int dataLeft=heads.front().c0;
            // header band: empty cells are neither labels nor inputs
            for(int i:T.cells){
                auto& c=R.cells[size_t(i)];
                if(c.r1<=headerRow&&c.empty){int f=fieldIn(p,c.r);if(f>=0){drop.push_back(f);st.headerCells++;}}
                else if(c.empty&&c.c1<dataLeft&&c.r0>headerRow){int f=fieldIn(p,c.r);if(f>=0){drop.push_back(f);st.titleCells++;}}
            }
            // each data row band: row titles at the left, then one group of cells per member
            set<int> doneRows;
            int assetRows=0;
            for(int r=headerRow+1;r<T.rows;r++){
                // title cells that cover this row inside the title columns
                vector<int> titles;set<int> seen;
                for(int k=0;k<dataLeft;k++){int i=m[size_t(r)][size_t(k)];if(i<0||seen.count(i))continue;seen.insert(i);if(!R.cells[size_t(i)].text.empty())titles.push_back(i);}
                string rowTitle;vector<string> chain;vector<string> subs;
                for(int i:titles)chain.push_back(R.cells[size_t(i)].text);
                // sub-labels: the cells after the first title are all segment words (day, month, year ...)
                bool segmented=false;
                if(titles.size()>=3){bool all=!segmentWord(R.cells[size_t(titles[0])].text);for(size_t q=1;q<titles.size();q++)if(!segmentWord(R.cells[size_t(titles[q])].text))all=false;segmented=all;}
                                if(segmented){chain.clear();chain.push_back(R.cells[size_t(titles[0])].text);for(size_t q=1;q<titles.size();q++)subs.push_back(R.cells[size_t(titles[q])].text);}
                // a row that carries its own inline labels inside the member columns is free-form: leave it to the old rules
                bool inline_=false;
                for(int i:T.cells){
                    auto& c=R.cells[size_t(i)];
                    if(c.r0!=r||c.c0<dataLeft||c.empty||marker(c.text)||bracketPair(c.text)||hasBoxGlyph(p,c.r))continue;
                    if(wide(compact(c.text)).size()>=5)inline_=true;
                }
                if(inline_){
                    // free row: "label cell, input cell, label cell, input cell ..." Every empty cell reads the text cell on its left.
                    tj["freeRows"]=tj.value("freeRows",0)+1;
                    vector<int> cellsInRow;for(int i:T.cells)if(R.cells[size_t(i)].r0==r)cellsInRow.push_back(i);
                    sort(cellsInRow.begin(),cellsInRow.end(),[&](int a,int b){return R.cells[size_t(a)].r.l<R.cells[size_t(b)].r.l;});
                    string last=rowTitle;
                    for(int i:cellsInRow){
                        auto& c=R.cells[size_t(i)];
                        if(!c.empty){if(!hasBoxGlyph(p,c.r)&&!marker(c.text)&&!bracketPair(c.text))last=c.text;continue;}
                        if(hasBoxGlyph(p,c.r)||isSquare(i)||last.empty())continue;
                        string key,status="needsConfirm",reason="无对应档案项，需人工确认含义后填写";
                        bool mobile=anyWord(last,{"手提","手机","移动电话","mobile"})&&!anyWord(last,{"其他","联络","紧急","家属","亲属","配偶","担保","传真"});
                        if(mobile&&(applicantWord(last)||applicantWord(rowTitle))){key="person.phone";status="editable";reason="标签明示申请者手提电话";}
                        else if(anyWord(last,{"其他","联络","紧急","家属","亲属"}))reason="标签指向其他联络人，不套用申请者资料";
                        J sj={{"table",ti},{"row",r},{"col",c.c0},{"rowTitle",rowTitle},{"labelCell",last},{"free",true}};
                        addFieldOrUpdate({c.r.l+1,c.r.b+1,c.r.r-1,c.r.t-1},last,"",sj,status,reason,true,key);
                    }
                    continue;
                }
                rowTitle=joinChain(chain);
                string reservedBy;
                for(auto& c:chain)if(reserved(c)){reservedBy=reservedWord(c);break;}
                if(rowTitle.empty())continue;
                for(auto& h:heads){
                    vector<int> data;set<int> s2;
                    for(int i:T.cells){
                        auto& c=R.cells[size_t(i)];
                        if(c.r0>r||c.r1<r||c.c0<dataLeft)continue;
                        // the cell must start inside this member's column span
                        if(c.r.x()<h.r.l-1||c.r.x()>h.r.r+1)continue;
                        if(c.r0<r)continue; // spans from above: handled in the row where it starts
                        data.push_back(i);
                    }
                    sort(data.begin(),data.end(),[&](int a,int b){return R.cells[size_t(a)].r.l<R.cells[size_t(b)].r.l;});
                    vector<int> empties;
                    for(int i:data){auto& c=R.cells[size_t(i)];if(c.empty&&!hasBoxGlyph(p,c.r)&&!isSquare(i))empties.push_back(i);}
                    for(int i:data){
                        auto& c=R.cells[size_t(i)];
                        meta[i]={{"table",ti},{"row",r},{"rowTitle",rowTitle},{"colTitle",h.text},{"member",h.role}};
                        bool isMarker=!c.empty&&marker(c.text),isParen=!c.empty&&bracketPair(c.text);
                        if(c.empty||isMarker||isParen){}else continue;
                        if(hasBoxGlyph(p,c.r)||isSquare(i))continue;
                        if(reservedBy.empty())releaseLabelLocks(c.r);
                        Box area=c.r;string label=rowTitle;string seg;
                        if(segmented&&int(empties.size())==int(subs.size())){
                            for(size_t q=0;q<empties.size();q++)if(empties[q]==i){seg=subs[q];label=rowTitle+" · "+seg;}
                        }
                        string who=h.role==0?"申请者":"家庭成员"+to_string(h.role);label+=" · "+who;
                        string section=h.role==0?"申请者":"家庭成员"+to_string(h.role);
                        // an input position inside a marked or bracketed cell excludes the printed text
                        if(isMarker||isParen){
                            double edge=c.r.l;Box ink={1e9,1e9,-1e9,-1e9};
                            for(size_t k:c.runs){auto& rr=p.runs[k].rect;ink={min(ink.l,rr.l),min(ink.b,rr.b),max(ink.r,rr.r),max(ink.t,rr.t)};}
                            if(isMarker){area={ink.r+1.5,c.r.b+1,c.r.r-1,c.r.t-1};edge=ink.r;st.markers++;label=rowTitle+" · "+c.text;}
                            else{
                                // main part before the bracket and the check part inside it
                                vector<Box> par;for(auto& g:p.glyphs)if(c.r.has(g.rect.x(),g.rect.y(),.1)){auto t=foldWide(wide(g.text));if(t==L"("||t==L")")par.push_back(g.rect);}
                                if(par.size()==2){
                                    Box main={c.r.l+1,c.r.b+1,par[0].l-1,c.r.t-1},chk={par[0].r+.5,c.r.b+1,par[1].l-.5,c.r.t-1};
                                    string status=h.role==0?"needsConfirm":"needsConfirm";
                                    J sj={{"table",ti},{"row",r},{"col",c.c0},{"rowTitle",rowTitle},{"colTitle",h.text},{"member",h.role},{"part","idMain"}};
                                    if(!reservedBy.empty())continue;
                                    addFieldOrUpdate(main,label+" · 号码",section,sj,"needsConfirm","身份证类号码需人工确认，不自动套用",false,"");
                                    sj["part"]="idCheck";chk.l=chk.l;
                                    if(chk.r-chk.l>=8&&chk.t-chk.b>=8){
                                        addFieldOrUpdate(chk,label+" · 括号内校验位",section,sj,"needsConfirm","括号内校验位，需人工确认",false,"");st.parens++;
                                    }
                                    continue;
                                }
                                area={c.r.l+1,c.r.b+1,c.r.r-1,c.r.t-1};
                            }
                            (void)edge;
                        }
                        if(!reservedBy.empty()){
                            lockCell(area,rowTitle,"行标题："+reservedBy,"行标题含「"+reservedBy+"」，属于合计、审批或签署类行，不可作为普通可写位");continue;
                        }
                        string status="needsConfirm",reason="无对应档案项，需人工确认含义后填写",key;
                        bool english=false;for(auto& t:chain)if(englishWord(t))english=true;
                        if(h.role!=0)reason="家庭成员列，不套用申请者资料，需人工确认";
                        else if(english)reason="英文姓名行，不能由中文全名填入";
                        else{
                            string last=chain.empty()?"":chain.back();string base=compact(rowTitle);
                            string t=compact(chain.back());
                            for(auto pre:{"中文","本人","申请者","申请人"})if(t.rfind(pre,0)==0&&t.size()>strlen(pre))t=t.substr(strlen(pre));
                            if(chain.size()==1&&!seg.empty()==false){key=keyOf(t);if(key=="person.name"||key=="person.phone"||key=="person.email"){status="editable";reason="申请者列与行标题明确匹配";}else key="";}
                            if(key.empty()&&chain.size()==1&&segmented&&!seg.empty()&&(t=="出生日期"||t=="出生年月日")){
                                auto s=compact(seg);key=string("person.birthday.")+(s=="日"?"day":s=="月"?"month":s=="年"?"year":"");
                                if(key.back()=='.'){key.clear();}else{status="editable";reason="申请者列、出生日期行与「"+seg+"」子标签一一对应";}
                            }
                        }
                        J sj={{"table",ti},{"row",r},{"col",c.c0},{"rowTitle",rowTitle},{"colTitle",h.text},{"member",h.role},{"who",who}};
                        if(!seg.empty())sj["segment"]=seg;
                        if(!seg.empty())st.segments++;
                        addFieldOrUpdate(area,label,section,sj,status,reason,true,key);
                    }
                }
                if(rowTitle.find("(")!=string::npos&&chain.size()>=2)assetRows++;
            }
            tj["indexedRows"]=assetRows;
        }
        J gj=J::array();(void)gj;
        if(sideBySide)tj["note"]="表头从第一列开始：并列区块，交给原有标签配对规则，不套成员表逻辑";
        tables.push_back(tj);
    }
    // update an existing field that sits in this area, or add a new one
    void addFieldOrUpdate(Box area,const string& label,const string& section,const J& sj,const string& status,const string& reason,bool allowKey,const string& key){
        int f=fieldIn(p,area);
        if(f>=0){
            auto& fj=p.fields[size_t(f)];
            fj["label"]=label;fj["section"]=section;fj["key"]=allowKey?key:"";fj["keySource"]=key.empty()?"none":"structure";fj["bindNote"]=reason;
            fj.erase("roleEvidence");
            describe(fj,sj,status,reason);st.relabelled++;
            return;
        }
        addField(area,label,allowKey?key:"",section,"cell",sj,status,reason);
    }
    // stacked free lines of equal width form a column; the nearest header above names it
    void columns(){
        struct L{double pos,a,b;};vector<L> lines;
        auto usedEdge=[&](double pos,double a,double b){
            for(auto& c:R.cells)if((abs(c.r.b-pos)<1.6||abs(c.r.t-pos)<1.6)&&min(c.r.r,b)-max(c.r.l,a)>(b-a)*.5)return true;
            return false;
        };
        for(auto& l:R.H)for(auto& s:l.segs){double w=s.b-s.a;if(w>=36&&w<=260&&!usedEdge(l.pos,s.a,s.b))lines.push_back({l.pos,s.a,s.b});}
        sort(lines.begin(),lines.end(),[](const L& x,const L& y){return x.pos>y.pos;});
        vector<bool> used(lines.size(),false);
        for(size_t i=0;i<lines.size();i++){
            if(used[i])continue;
            vector<size_t> col={i};
            for(size_t j=i+1;j<lines.size();j++)if(!used[j]&&abs(lines[j].a-lines[i].a)<4&&abs(lines[j].b-lines[i].b)<4)col.push_back(j);
            if(col.size()<3)continue;
            for(size_t j:col)used[j]=true;
            double top=lines[col.front()].pos,l=lines[i].a,r=lines[i].b;
            // header: nearest short text above the first line whose centre falls over the column
            string header;Box hr;double best=1e9;
            for(auto& t:p.runs){
                auto v=compact(t.text);auto w=wide(v);
                if(w.empty()||w.size()>12||digits(v)||bracketPair(t.text)||t.rect.b<top+4||t.rect.b-top>70)continue;
                if(t.rect.x()<l-12||t.rect.x()>r+12)continue;
                double d=t.rect.b-top;if(d<best){best=d;header=t.text;hr=t.rect;}
            }
            if(header.empty())continue;
            // row labels: the leftmost text of each line's band
            colList.push_back({{"header",header},{"lines",col.size()},{"rect",Box{l,lines[col.back()].pos,r,top}.json()}});
            bool sign=anyWord(header,{"签署","签名","签字","盖章","签章"})||reserved(header);
            vector<string> rowLabel;
            for(size_t j:col){
                double y=lines[j].pos+8;string lab;double left=1e9;
                for(auto& t:p.runs)if(abs(t.rect.y()-y)<10&&t.rect.r<=l+1&&t.rect.l<left&&!bracketPair(t.text)&&!digits(compact(t.text))){left=t.rect.l;lab=t.text;}
                rowLabel.push_back(lab);
            }
            int fam=0;
            for(size_t q=0;q<col.size();q++){
                auto& ln=lines[col[q]];Box area={ln.a,ln.pos+1,ln.b,ln.pos+17};
                string lab=rowLabel[q];int role=-1;
                if(applicantWord(lab))role=0;else if(memberWord(lab))role=++fam;
                string label=header+(lab.empty()?"":" · "+lab+(role>0?to_string(role):""));
                if(sign){lockCell(area,header,"列标题："+compact(header),"同列 "+to_string(col.size())+" 条线的列标题为「"+header+"」，属于签署类位置，不可作为普通可写位");st.columnLocks++;continue;}
                string key;string status="needsConfirm",reason="无对应档案项，需人工确认";
                if(role==0){
                    string t=compact(header);
                    key=keyOf(t);
                    if(key=="person.name"){status="editable";reason="列标题与申请者行明确匹配";}else key.clear();
                }else if(role>0)reason="家庭成员行，不套用申请者资料";
                J sj={{"column",st.columns},{"colTitle",header},{"rowTitle",lab},{"member",role},{"linesInColumn",col.size()}};
                {
                    vector<Box> par;
                    for(auto& g:p.glyphs)if(area.has(g.rect.x(),g.rect.y(),-1)){auto t=foldWide(wide(g.text));if(t==L"("||t==L")")par.push_back(g.rect);}
                    sort(par.begin(),par.end(),[](Box a,Box b){return a.l<b.l;});
                    if(par.size()==2&&par[0].r<par[1].l){
                        Box mainBox={area.l,area.b,par[0].l-1,area.t},chk={par[0].r+.5,area.b,par[1].l-.5,area.t};
                        J sj2={{"column",st.columns},{"colTitle",header},{"rowTitle",lab},{"member",role},{"linesInColumn",col.size()},{"part","main"}};
                        int g=fieldIn(p,mainBox);
                        if(g>=0){auto& fj=p.fields[size_t(g)];fj["label"]=label+" · 号码";fj["key"]="";fj["keySource"]="none";fj.erase("roleEvidence");describe(fj,sj2,"needsConfirm","号码类字段，需人工确认");st.relabelled++;}
                        else addField(mainBox,label+" · 号码","",section(role),"line",sj2,"needsConfirm","号码类字段，需人工确认");
                        sj2["part"]="check";
                        if(chk.r-chk.l>=8){if(fieldIn(p,chk)<0)addField(chk,label+" · 括号内","",section(role),"line",sj2,"needsConfirm","括号内校验位，需人工确认");st.parens++;}
                        continue;
                    }
                }
                int f=fieldIn(p,area);
                if(f>=0){auto& fj=p.fields[size_t(f)];
                    string old=fj["label"];auto ow=wide(compact(old));
                    bool poor=old.empty()||old.rfind("空白位置",0)==0||ow.size()<=1||applicantWord(old)||memberWord(old)||bracketPair(old)||digits(compact(old));
                    if(!poor)continue;
                    fj["label"]=label;fj["key"]=key;fj["keySource"]=key.empty()?"none":"structure";fj["bindNote"]=reason;fj.erase("roleEvidence");describe(fj,sj,status,reason);st.relabelled++;}
                else addField(area,label,key,section(role),"line",sj,status,reason);
            }
            st.columns++;
            commitDrops();
        }
    }
    static string section(int role){return role==0?"申请者":role>0?"家庭成员"+to_string(role):"";}
    // guard: relative / contact areas never reuse the applicant's profile
    void roleAreas(){
        for(auto& c:R.cells){
            if(c.empty)continue;
            bool rel=anyWord(c.text,{"亲属","家属","亲戚","联络人","担保人","介绍人","监护人","配偶"});
            if(!rel)continue;
            for(auto& f:p.fields){
                if(f["method"]=="widget")continue;
                Box b=box(f["rect"]);if(!c.r.has(b.x(),b.y(),-1.5))continue;
                string key=f["key"];
                if(key.rfind("person.",0)==0){
                    f["key"]="";f["keySource"]="structure";f["review"]=true;f["status"]="needsConfirm";
                    f["bindNote"]="所在区域含「亲属/联络人」等角色词，字段不属于申请者本人，角色不明，弃填";f["statusReason"]=f["bindNote"];
                    st.relabelled++;
                }
            }
        }
        // address blocks under a mailing / residence heading are two different addresses
        for(auto& T:R.tables){
            for(int i:T.cells){
                auto& c=R.cells[size_t(i)];
                if(c.empty||c.r0!=0||c.c1==c.c0)continue;
                if(!anyWord(c.text,{"通讯地址","居住地址","住址","邮寄地址","通信地址"}))continue;
                for(auto& f:p.fields){
                    if(f["method"]=="widget")continue;
                    Box b=box(f["rect"]);if(b.x()<c.r.l||b.x()>c.r.r)continue;
                    if(b.y()>c.r.b+2||b.y()<T.r.b-1)continue;
                    string key=f["key"];
                    if(key=="person.address"||key=="person.postal"){
                        f["key"]="";f["keySource"]="structure";f["review"]=true;f["status"]="needsConfirm";
                        f["bindNote"]="地址区块「"+c.text.substr(0,24)+"」与档案中的单一地址不对应，不自动套用";f["statusReason"]=f["bindNote"];
                    }
                }
            }
        }
    }

    // A small empty cell with text right after it is a printed option square, not a text position.
    // Rows of equal empty squares with nothing after them are comb boxes (digits), which stay text positions.
    set<int> squares;
    void findSquares(){
        squares.clear();auto gut=gutterCells();
        for(int i=0;i<int(R.cells.size());i++){
            auto& c=R.cells[size_t(i)];
            double w=c.r.r-c.r.l,h=c.r.t-c.r.b;
            if(gut.count(i)||!c.empty||w<6||h<6||w>16||h>16||abs(w-h)>max(3.0,.3*max(w,h)))continue;
            bool label=false;
            for(auto& g:p.glyphs){
                double ov=min(g.rect.t,c.r.t)-max(g.rect.b,c.r.b);
                if(ov<.4*h||g.rect.l<c.r.r-.5||g.rect.l-c.r.r>12)continue;
                if(boxGlyph(g.text)||compact(g.text).empty())continue;
                label=true;break;
            }
            if(!label)continue;
            // a comb is three or more equal empty squares in a row (gutter cells do not count)
            int chain=1;
            for(int dir=-1;dir<=1;dir+=2){
                Box cur=c.r;
                for(int step=0;step<6;step++){
                    bool found=false;
                    for(int j=0;j<int(R.cells.size());j++){
                        if(j==i||gut.count(j))continue;auto& o=R.cells[size_t(j)];
                        if(!o.empty||abs(o.r.b-c.r.b)>1.5||abs(o.r.t-c.r.t)>1.5||abs((o.r.r-o.r.l)-w)>2.5||o.r.r-o.r.l<6)continue;
                        if(dir>0?abs(o.r.l-cur.r)<2.5:abs(o.r.r-cur.l)<2.5){cur=o.r;chain++;found=true;break;}
                    }
                    if(!found)break;
                }
            }
            bool comb=chain>=3;
            if(!comb)squares.insert(i);
        }
    }
    bool isSquare(int i){return squares.count(i)>0;}
    // The text to the left of a line on the same row, closest first, until a gap. A total or approval row names itself there.
    string leftOf(Box f,Box* span=nullptr){
        vector<const Glyph*> c;
        for(auto& t:p.runs){
            double cy=t.rect.y();
            if(cy<f.b-2||cy>f.t+2||t.rect.r>f.l+3)continue;
            c.push_back(&t);
        }
        sort(c.begin(),c.end(),[](const Glyph* a,const Glyph* b){return a->rect.r>b->rect.r;});
        vector<const Glyph*> used;double pos=f.l;
        for(auto t:c){
            if(pos-t->rect.r>22)break;
            if(t->rect.r>pos+3)continue;
            used.push_back(t);pos=min(pos,t->rect.l);
        }
        sort(used.begin(),used.end(),[](const Glyph* a,const Glyph* b){return a->rect.l<b->rect.l;});
        string out;for(auto t:used)out+=t->text;
        if(span&&!used.empty())*span={used.front()->rect.l,f.b,f.l,f.t};
        return out;
    }
    // "(甲)+(乙)+..." : a sum over member columns
    static bool sumFormula(const string& s){
        auto w=foldWide(wide(s));int marks=0;bool plus=false;
        for(size_t i=0;i+2<w.size();i++)if(w[i]==L'('&&w[i+2]==L')'&&w[i+1]!=L' ')marks++;
        for(auto c:w)if(c==L'+')plus=true;
        return marks>=2&&plus;
    }
    // A plain "名字" label still means the applicant's name, but never when the row says English / pinyin, or when a separate
    // surname label sits on the same row (then the field holds the given name only).
    void nameGuard(){
        for(auto& fj:p.fields){
            if(fj["method"]=="widget"||fj["key"]!="person.name")continue;
            Box b=box(fj["rect"]);
            vector<const Glyph*> row;
            for(auto& t:p.runs)if(t.rect.y()>=b.b-2&&t.rect.y()<=b.t+2)row.push_back(&t);
            sort(row.begin(),row.end(),[](const Glyph* a,const Glyph* c){return a->rect.l<c->rect.l;});
            string text=string(fj["label"])+" ";bool surname=false;
            for(auto t:row){
                text+=t->text;
                auto v=compact(t->text);
                if(v=="姓"||v=="姓氏"||v=="lastname"||v=="surname"||v=="familyname"||v=="姓:")surname=true;
            }
            string why;
            if(anyWord(string(fj["label"])+" "+leftOf(b),{"英文","english","拼音","pinyin"}))why="同一行标明英文或拼音姓名，不能由中文全名填入";
            else if(surname&&compact(fj["label"])=="名字")why="同一行另有「姓」标签，此处只是名，不能由全名填入";
            if(why.empty())continue;
            fj["key"]="";fj["keySource"]="structure";fj["bindNote"]=why;fj["review"]=true;fj["status"]="needsConfirm";fj["statusReason"]=why;fj.erase("roleEvidence");st.relabelled++;
        }
    }
    // Lines that no table owns (so no row title applies) are protected by what stands to their left on the same row.
    void rowContext(){
        int n=int(p.fields.size());
        for(int i=0;i<n;i++){
            auto& fj=p.fields[size_t(i)];
            string m=fj["method"];if(m=="widget"||m=="glyphBox"||fj.contains("structure"))continue;
            Box b=box(fj["rect"]);
            string ctx=leftOf(b);if(ctx.empty())continue;
            string word=reservedWord(ctx);bool sum=sumFormula(ctx);
            if(word.empty()&&!sum)continue;
            string rule=!word.empty()?"同行左侧标题："+word:"同行左侧公式：多列求和";
            string reason=!word.empty()?"同一行左侧「"+ctx.substr(0,60)+"」含「"+word+"」，属于合计、审批或签署类位置，不可作为普通可写位":"同一行左侧是多列求和公式「"+ctx.substr(0,60)+"」，结果由公式得出，不可作为普通可写位";
            lockCell(b,ctx.substr(0,40),rule,reason);st.rowLocks++;
        }
        commitDrops();
    }
    // "日期（日｜月｜年）": the order of the words says how the input is split. Segments come from the ruling around the input.
    vector<pair<string,string>> dateHints(vector<Box>& where){
        vector<pair<string,string>> out;
        vector<const Glyph*> rs;for(auto& t:p.runs)rs.push_back(&t);
        sort(rs.begin(),rs.end(),[](const Glyph* a,const Glyph* b){return abs(a->rect.y()-b->rect.y())>3?a->rect.y()>b->rect.y():a->rect.l<b->rect.l;});
        for(size_t i=0;i<rs.size();){
            size_t j=i+1;string line=rs[i]->text;Box r=rs[i]->rect;
            while(j<rs.size()&&abs(rs[j]->rect.y()-rs[i]->rect.y())<=3&&rs[j]->rect.l-r.r<14){line+=rs[j]->text;r={min(r.l,rs[j]->rect.l),min(r.b,rs[j]->rect.b),max(r.r,rs[j]->rect.r),max(r.t,rs[j]->rect.t)};j++;}
            i=j;
            auto w=foldWide(wide(line));
            size_t o=w.rfind(L'(');if(o==wstring::npos)continue;
            size_t e=w.find(L')',o);if(e==wstring::npos)continue;
            string order;int n=0;bool ok=true;
            for(size_t k=o+1;k<e;k++){
                wchar_t c=w[k];
                if(c==L'日'||c==L'月'||c==L'年'){order+=utf8(wstring(1,c));n++;}
                else if(c==L'|'||c==0xFF5C||c==L'/'||c==0xFF0F||c==L'-'||c==L' '||c==0x3000||c==0xB7||c==L'\\'){}
                else ok=false;
            }
            if(!ok||n<2||n>3)continue;
            string label;for(size_t k=0;k<o;k++)if(w[k]!=L' ')label+=utf8(wstring(1,w[k]));
            out.push_back({label,order});where.push_back(r);
        }
        return out;
    }
    void dates(){
        vector<Box> where;auto hints=dateHints(where);
        for(size_t h=0;h<hints.size();h++){
            Box lab=where[h];int need=0;vector<string> tok;
            for(auto w:wide(hints[h].second)){tok.push_back(utf8(wstring(1,w)));need++;}
            string label=hints[h].first.empty()?string("日期"):hints[h].first;
            vector<Box> cells;string how;double bandB=lab.b,bandT=lab.t;
            // closed boxes: |need| empty cells in a row right of the label
            vector<int> ids;
            for(int i=0;i<int(R.cells.size());i++){
                auto& c=R.cells[size_t(i)];
                double ov=min(c.r.t,bandT)-max(c.r.b,bandB);
                if(c.empty&&ov>=.5*(bandT-bandB)&&c.r.l>=lab.r-6&&c.r.r-c.r.l>=10)ids.push_back(i);
            }
            sort(ids.begin(),ids.end(),[&](int a,int b){return R.cells[size_t(a)].r.l<R.cells[size_t(b)].r.l;});
            if(int(ids.size())>=need){
                vector<int> run;
                for(int i:ids){if(!run.empty()&&R.cells[size_t(i)].r.l-R.cells[size_t(run.back())].r.r>3)run.clear();run.push_back(i);if(int(run.size())==need){if(R.cells[size_t(run.front())].r.l-lab.r<100)break;run.clear();}}
                if(int(run.size())==need){for(int i:run)cells.push_back(shrink(R.cells[size_t(i)].r,1.2));how="closed";}
            }
            // open frame: a baseline with short dividers rising from it (the top edge may be missing)
            if(cells.empty()){
                for(auto& hl:R.H){
                    if(hl.pos<lab.b-8||hl.pos>lab.b+5)continue;
                    for(auto& sg:hl.segs){
                        if(sg.a<lab.r-6||sg.a-lab.r>100||sg.b-sg.a<30)continue;
                        vector<double> xs;double rise=0;
                        for(auto& vl:R.V){
                            if(vl.pos<sg.a-2||vl.pos>sg.b+2)continue;
                            for(auto& vs:vl.segs)if(abs(vs.a-hl.pos)<=2.2&&vs.b-vs.a>=6){xs.push_back(vl.pos);rise=max(rise,vs.b-vs.a);}
                        }
                        sort(xs.begin(),xs.end());
                        vector<double> u;for(double x:xs)if(u.empty()||x-u.back()>2.5)u.push_back(x);
                        if(u.empty()||u.front()>sg.a+3)u.insert(u.begin(),sg.a);
                        if(u.back()<sg.b-3)u.push_back(sg.b);
                        if(int(u.size())-1!=need||rise<8)continue;
                        rise=min(rise,24.0);
                        for(int k=0;k<need;k++)cells.push_back({u[size_t(k)]+1.5,hl.pos+1.5,u[size_t(k+1)]-1.5,hl.pos+rise-1.5});
                        how="open";break;
                    }
                    if(!cells.empty())break;
                }
            }
            if(int(cells.size())!=need)continue;
            for(int k=0;k<need;k++){
                if(fieldIn(p,cells[size_t(k)])>=0&&p.fields[size_t(fieldIn(p,cells[size_t(k)]))].contains("structure")&&p.fields[size_t(fieldIn(p,cells[size_t(k)]))]["structure"].contains("segment"))continue;
                J sj={{"segment",tok[size_t(k)]},{"dateOrder",hints[h].second},{"frame",how},{"rowTitle",label}};
                addFieldOrUpdate(cells[size_t(k)],label+" · "+tok[size_t(k)],"",sj,"needsConfirm","日期分段：版面「"+hints[h].second+"」的顺序与输入框一一对应；无对应档案项，需人工确认",false,"");
                st.dateSegments++;
            }
        }
        commitDrops();
    }
    // Section scope: a heading line such as "第五部分" followed by a sentence that says "only one" rules the boxes below it.
    // The members are the boxes in the left-most column of that section, plus any box on the same row as one of them.
    // Boxes indented under an option (sub-choices) are other groups and never excluded by it.
    struct Scope{string type,text;};
    map<int,Scope> sectionScope(const vector<Box>& boxes,const vector<int>& cells,vector<int>& anchor){
        static const initializer_list<const char*> one={"只可选择一个","只可选择一项","只能选择一个","只能选择一项","只可选一","选择其中一项","选择其中一个","请选择一个","择一","单选","onlyone","selectone","chooseone"};
        static const initializer_list<const char*> many={"可选择多项","可选多项","可多选","多选","选择所有适用","可选择多于一项","selectallthatapply","multiple"};
        map<int,Scope> out;anchor.assign(boxes.size(),-1);
        map<int,vector<int>> bySection;map<int,Box> headRect;map<int,string> instr;
        for(size_t i=0;i<boxes.size();i++){
            if(cells[i]>=0&&meta.count(cells[i])&&int(meta[cells[i]].value("member",-1))>=0)continue;
            const Glyph* best=nullptr;double d=1e9;
            for(auto& t:p.runs){
                auto v=compact(t.text);auto w=wide(v);
                if(w.size()<4||w.size()>5||w.front()!=L'第'||w.substr(w.size()-2)!=L"部分")continue;
                if(t.rect.b<boxes[i].t-2)continue;
                double dd=t.rect.b-boxes[i].t;if(dd<d){d=dd;best=&t;}
            }
            if(!best)continue;
            int key=int(&*best-&p.runs[0]);
            bySection[key].push_back(int(i));headRect[key]=best->rect;
        }
        for(auto& kv:bySection){
            Box h=headRect[kv.first];
                        // only the heading line and the line(s) directly below it, above the first box
            string head;double top=0;for(int i:kv.second)top=max(top,boxes[size_t(i)].t);
            for(auto& t:p.runs)if(t.rect.y()<=h.t+3&&t.rect.y()>=top+2&&t.rect.y()>=h.b-26)head+=t.text;
            string type=anyWord(head,one)?"exclusive":anyWord(head,many)?"multiple":"";
            if(type.empty())continue;
            double left=1e9;for(int i:kv.second)left=min(left,boxes[size_t(i)].l);
            vector<int> anc;
            for(int i:kv.second)if(abs(boxes[size_t(i)].l-left)<3)anc.push_back(i);
            for(int i:kv.second){
                bool in=false;for(int a:anc)if(a==i||abs(boxes[size_t(a)].y()-boxes[size_t(i)].y())<5)in=true;
                if(in)anchor[size_t(i)]=kv.first;
            }
            out[kv.first]={type,head.substr(0,80)};
        }
        return out;
    }
    // A text candidate may never cross a tick position
    void overlapGuard(){
        vector<Box> sq;for(auto& f:p.fields)if(f["method"]=="glyphBox")sq.push_back(box(f["rect"]));
        if(sq.empty())return;
        for(size_t i=0;i<p.fields.size();i++){
            auto& f=p.fields[i];string m=f["method"];if(m=="widget"||m=="glyphBox")continue;
            Box b=box(f["rect"]);
            for(auto& s:sq){
                double a=(min(b.r,s.r)-max(b.l,s.l))*(min(b.t,s.t)-max(b.b,s.b));
                if(min(b.r,s.r)>max(b.l,s.l)&&min(b.t,s.t)>max(b.b,s.b)&&a>1){drop.push_back(int(i));st.tickOverlap++;break;}
            }
        }
        commitDrops();
    }

    int cellOf(Box b){
        int best=-1;double area=1e18;
        for(int i=0;i<int(R.cells.size());i++){auto& c=R.cells[size_t(i)];if(c.r.has(b.x(),b.y())){double a=(c.r.r-c.r.l)*(c.r.t-c.r.b);if(a<area){area=a;best=i;}}}
        return best;
    }
    // Square glyphs (printed boxes) are static page content. They are NOT native controls and carry no field value:
    // a confirmed tick is drawn as a vector mark inside the box, then verified on reopen.
    void checkboxes(){
        struct B{Box r;int cell=-1;string label;double labelEnd=0;bool drawn=false;};
        vector<B> bx;
        for(size_t i=0;i<p.glyphs.size()&&bx.size()<400;i++){
            auto& g=p.glyphs[i];if(!boxGlyph(g.text))continue;
            if(g.rect.r-g.rect.l<4||g.rect.t-g.rect.b<4)continue;
            B b;b.r=g.rect;b.cell=cellOf(g.rect);b.labelEnd=g.rect.r;
            vector<const Glyph*> follow;
            for(auto& h:p.glyphs)if(&h!=&g&&abs(h.rect.y()-g.rect.y())<3&&h.rect.l>=g.rect.r-.5&&!boxGlyph(h.text))follow.push_back(&h);
            sort(follow.begin(),follow.end(),[](const Glyph* a,const Glyph* c){return a->rect.l<c->rect.l;});
            double edge=g.rect.r;int n=0;
            for(auto h:follow){
                bool nextBox=false;
                for(auto& o:p.glyphs)if(boxGlyph(o.text)&&abs(o.rect.y()-g.rect.y())<3&&o.rect.l>g.rect.r&&o.rect.l<=h->rect.l){nextBox=true;break;}
                if(nextBox||h->rect.l-edge>(n==0?16:9)||n>=14)break;
                b.label+=h->text;edge=h->rect.r;n++;
            }
            b.labelEnd=edge;bx.push_back(b);
        }
        // printed option squares (drawn boxes)
        {
            vector<size_t> kill;
            for(int ci:squares){
                if(bx.size()>=400)break;
                auto& c=R.cells[size_t(ci)];
                B b;b.drawn=true;b.r=shrink(c.r,.4);b.cell=meta.count(ci)?ci:-1;b.labelEnd=b.r.r;
                double h=b.r.t-b.r.b;
                vector<const Glyph*> follow;
                for(auto& g:p.glyphs){
                    double ov=min(g.rect.t,b.r.t)-max(g.rect.b,b.r.b);
                    if(ov>=.4*h&&g.rect.l>=b.r.r-.5&&!boxGlyph(g.text))follow.push_back(&g);
                }
                sort(follow.begin(),follow.end(),[](const Glyph* a,const Glyph* c2){return a->rect.l<c2->rect.l;});
                double edge=b.r.r;int n=0;
                for(auto g:follow){
                    bool nextBox=false;
                    for(int cj:squares)if(cj!=ci&&R.cells[size_t(cj)].r.l>b.r.r&&R.cells[size_t(cj)].r.l<=g->rect.l&&abs(R.cells[size_t(cj)].r.y()-b.r.y())<h)nextBox=true;
                    if(nextBox||g->rect.l-edge>(n==0?16:9)||n>=14)break;
                    b.label+=g->text;edge=g->rect.r;n++;
                }
                b.labelEnd=edge;bx.push_back(b);st.squares++;
                // a text candidate left on a printed square is withdrawn (a square takes a tick, not text)
                for(size_t k=0;k<p.fields.size();k++){
                    if(p.fields[k]["method"]=="widget"||p.fields[k]["method"]=="glyphBox")continue;
                    Box fb=box(p.fields[k]["rect"]);
                    if(min(fb.r,c.r.r)>max(fb.l,c.r.l)&&min(fb.t,c.r.t)>max(fb.b,c.r.b))drop.push_back(int(k));
                }
            }
            commitDrops();
        }
        if(bx.empty())return;
        vector<int> uf(bx.size());iota(uf.begin(),uf.end(),0);
        function<int(int)> root=[&](int x){return uf[size_t(x)]==x?x:uf[size_t(x)]=root(uf[size_t(x)]);};
        vector<string> how(bx.size(),"single");
        vector<Box> rects;vector<int> cellIds;for(auto& b:bx){rects.push_back(b.r);cellIds.push_back(b.cell);}
        vector<int> anchor;auto scopes=sectionScope(rects,cellIds,anchor);
        {
            map<int,int> firstOf;
            for(size_t i=0;i<bx.size();i++)if(anchor[i]>=0){
                how[i]="section";
                if(firstOf.count(anchor[i]))uf[size_t(root(int(i)))]=root(firstOf[anchor[i]]);else firstOf[anchor[i]]=int(i);
            }
        }
        for(size_t i=0;i<bx.size();i++)for(size_t j=i+1;j<bx.size();j++){
            auto& a=bx[i];auto& b=bx[j];
            if((anchor[i]>=0)!=(anchor[j]>=0)||(anchor[i]>=0&&anchor[i]!=anchor[j]))continue;
            if(anchor[i]>=0)continue;
            bool sameLine=abs(a.r.y()-b.r.y())<3;
            if(a.cell>=0&&a.cell==b.cell){uf[size_t(root(int(i)))]=root(int(j));how[i]=how[j]="cell";}
            else if(sameLine&&a.cell<0&&b.cell<0){
                auto& L=a.r.l<b.r.l?a:b;auto& Rr=a.r.l<b.r.l?b:a;
                bool clear=true;for(auto& g:p.glyphs)if(abs(g.rect.y()-L.r.y())<3&&g.rect.l>=L.labelEnd-.5&&g.rect.r<=Rr.r.l+.5&&compact(g.text)!="")clear=false;
                if(Rr.r.l-L.labelEnd<=120&&clear){uf[size_t(root(int(i)))]=root(int(j));how[i]=how[j]="row";}
            }
            else if(a.cell<0&&b.cell<0&&abs(a.r.l-b.r.l)<2.5&&abs(a.r.y()-b.r.y())<=24&&!sameLine){
                uf[size_t(root(int(i)))]=root(int(j));if(how[i]=="single")how[i]="column";if(how[j]=="single")how[j]="column";
            }
        }
        map<int,vector<size_t>> groups;for(size_t i=0;i<bx.size();i++)groups[root(int(i))].push_back(i);
        J gl=J::array();int gid=0;
        static const initializer_list<const char*> exclusiveWords={"只可选择一个","只可选择一项","只能选择一个","只能选择一项","只可选一","选择其中一项","选择其中一个","请选择一个","择一","单选","onlyone","selectone","chooseone"};
        static const initializer_list<const char*> multipleWords={"可选择多项","可选多项","可多选","多选","选择所有适用","可选择多于一项","selectallthatapply","multiple"};
        static const initializer_list<const char*> sensitiveWords={"性别","婚姻","残疾","怀孕","综援","综合社会保障","宗教","种族","健康","病","福利","国籍","安老","离婚","身份"};
        for(auto& kv:groups){
            auto& ids2=kv.second;
            sort(ids2.begin(),ids2.end(),[&](size_t a,size_t b){return abs(bx[a].r.y()-bx[b].r.y())>3?bx[a].r.y()>bx[b].r.y():bx[a].r.l<bx[b].r.l;});
            Box all={1e9,1e9,-1e9,-1e9};
            for(size_t i:ids2){auto r=bx[i].r;all={min(all.l,r.l),min(all.b,r.b),max(all.r,r.r),max(all.t,r.t)};}
            string title,colTitle;int member=-1;string how2=how[ids2.front()];
            int cell=bx[ids2.front()].cell;
            if(cell>=0&&meta.count(cell)){auto& mt=meta[cell];title=mt["rowTitle"];colTitle=mt["colTitle"];member=mt["member"];}
            string evidenceText;
            if(cell>=0)evidenceText=R.cells[size_t(cell)].text;
            if(title.empty()){
                double best=-1e9;
                for(auto& t:p.runs){if(abs(t.rect.y()-bx[ids2.front()].r.y())<5&&t.rect.r<=all.l+1&&t.rect.r>best&&!hasBoxGlyph(p,t.rect)){best=t.rect.r;title=t.text;}}
            }
            if(title.empty()){double nearest=1e9;for(auto& t:p.runs)if(t.rect.l<all.r+20&&t.rect.r>all.l-4&&t.rect.b>=all.t-2&&t.rect.b-all.t<26&&!hasBoxGlyph(p,t.rect)&&t.rect.b-all.t<nearest){nearest=t.rect.b-all.t;title=t.text;}}
            for(auto& t:p.runs)if(t.rect.r>all.l-2&&t.rect.l<all.r+160&&t.rect.b>=all.t-2&&t.rect.b-all.t<26&&!hasBoxGlyph(p,t.rect))evidenceText+=t.text;
            string rowEv;for(auto& t:p.runs)if(abs(t.rect.y()-all.y())<5&&t.rect.r<=all.l+1)rowEv+=t.text;
            string ctx=title+evidenceText+rowEv;
            string type=anyWord(ctx,exclusiveWords)?"exclusive":anyWord(ctx,multipleWords)?"multiple":"unknown";
            string scopeText;
            if(anchor[ids2.front()]>=0){type=scopes[anchor[ids2.front()]].type;scopeText=scopes[anchor[ids2.front()]].text;}
            string opts;for(size_t i:ids2)opts+=bx[i].label+" ";
            bool sensitive=anyWord(title+opts+evidenceText,sensitiveWords);
            string typeNote=!scopeText.empty()?"章节说明「"+scopeText+"」：同一章节最左列及同行的"+to_string(ids2.size())+"个方框为一组，"+(type=="exclusive"?"只选一项":"可多选")+"；缩进的子选项不并入":type=="exclusive"?"文字明示只选一项":type=="multiple"?"文字明示可多选":"版面没有说明单选或多选，不猜测：逐项人工确认";
            J options=J::array();
            for(size_t i:ids2){
                auto& b=bx[i];string optLabel=b.label.empty()?string("选项"):b.label;
                string who=member<0?string():member==0?string("申请者"):"家庭成员"+to_string(member);
                string label=(title.empty()?string("勾选框"):title)+" · "+optLabel+(who.empty()?string():" · "+who);
                string id=newId();
                p.add(b.r,label,"",id,who,0);
                auto& f=p.fields.back();f["method"]="glyphBox";f["shape"]=b.drawn?"drawnSquare":"glyph";f["kind"]="checkbox";f["mark"]="tick";f["group"]=gid;f["groupType"]=type;f["option"]=optLabel;
                f["sensitive"]=sensitive;f["autofill"]=false;f["keySource"]="none";
                describe(f,{{"group",gid},{"groupBy",how2},{"title",title},{"member",member}},"needsConfirm",sensitive?"敏感项：不自动代选，只能由本人逐项确认后勾选":"勾选框是页面字形，不是表单控件；需人工确认后才画勾");
                options.push_back({{"id",id},{"option",optLabel},{"rect",b.r.json()}});
                st.boxes++;
            }
            gl.push_back({{"group",gid},{"title",title},{"type",type},{"typeNote",typeNote},{"grouping",how2},{"sensitive",sensitive},{"member",member},{"options",options}});
            gid++;
        }
        boxReport={{"glyphBoxes",bx.size()-size_t(st.squares)},{"drawnSquares",st.squares},{"groups",gl},{"nativeControls",p.controls.size()},{"note","方框字形来自文字层，与原生控件分开统计；勾选只画矢量对勾，不改文字"}};
    }
    void run(){
        auto gut=gutterCells();
        for(int g:gut){int f=fieldIn(p,R.cells[size_t(g)].r);if(f>=0){drop.push_back(f);}}
        st.gutters=int(gut.size());
        findSquares();
        for(size_t t=0;t<R.tables.size()&&t<60;t++)table(int(t));
        commitDrops();
        roleAreas();
        columns();
        commitDrops();
        nameGuard();
        rowContext();
        dates();
        checkboxes();
        overlapGuard();
    }
};
J apply(Page& p,const Raster& img){
    J out={{"protocol","pdfkit.region-tables/1"}};
    try{
        Builder r(p,img);
        out["strokes"]=r.R.strokes;out["thinFills"]=r.R.thinFills;out["hLines"]=r.R.H.size();out["vLines"]=r.R.V.size();
        out["cells"]=r.R.cells.size();
        r.run();
        out["tableCount"]=r.R.tables.size();out["tables"]=r.tables;out["columnList"]=r.colList;out["checkboxes"]=r.boxReport;out["checkboxFields"]=r.st.boxes;
        out["gutters"]=r.st.gutters;out["headerCellsRemoved"]=r.st.headerCells;out["titleCellsRemoved"]=r.st.titleCells;out["removed"]=r.st.removed;out["added"]=r.st.added;
        out["relabelled"]=r.st.relabelled;out["locked"]=r.st.locked;out["segments"]=r.st.segments;out["markers"]=r.st.markers;
        out["rowLocks"]=r.st.rowLocks;out["labelLocksReleased"]=r.st.released;out["dateSegments"]=r.st.dateSegments;out["tickOverlapRemoved"]=r.st.tickOverlap;out["drawnSquares"]=r.st.squares;out["parens"]=r.st.parens;out["columns"]=r.st.columns;out["columnLocks"]=r.st.columnLocks;
        J sig=J::array();for(auto& t:r.tables)if(!t["members"].empty()){J s=J::array();for(auto& m:t["members"])s.push_back(m["header"]);sig.push_back(s);}
        out["memberSignatures"]=sig;
    }catch(const exception& e){out["error"]=e.what();}
    return out;
}
J summary(const Page& p){
    auto R=lattice::build(p);
    J out={{"protocol","pdfkit.region-tables/1"},{"cells",R.cells.size()},{"tables",J::array()}};
    for(auto& t:R.tables){
        int empty=0;for(int i:t.cells)if(R.cells[size_t(i)].empty)empty++;
        J row={{"rect",t.r.json()},{"rows",t.rows},{"cols",t.cols},{"cells",t.cells.size()},{"emptyCells",empty},{"grid",J::array()}};
        for(int i:t.cells){auto& c=R.cells[size_t(i)];row["grid"].push_back({{"r0",c.r0},{"r1",c.r1},{"c0",c.c0},{"c1",c.c1},{"rect",c.r.json()},{"text",c.text.substr(0,40)}});}
        out["tables"].push_back(row);
    }
    return out;
}
}

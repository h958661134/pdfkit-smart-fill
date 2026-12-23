// v0.7.0 structure recovery. Thin filled rectangles and stroked edges are the same thing to a reader (a ruling line), so
// both are normalised into one set of horizontal / vertical lines, merged, and the minimal enclosed cells are found per
// connected region. Several tables on one page, gutters and nested sub-cells all come out of the same pass. Nothing here
// knows a form: no file name, no coordinates, no sample id.
namespace lattice {
struct Seg{double a,b;};
struct Line{double pos;vector<Seg> segs;};
struct Cell{Box r;int table=-1;int r0=0,r1=0,c0=0,c1=0;string text;vector<int> runs;bool empty=true;};
struct Table{Box r;vector<int> cells;vector<double> xs,ys;int rows=0,cols=0;};
struct Result{
    vector<Line> H,V;vector<Cell> cells;vector<Table> tables;
    int strokes=0,thinFills=0,borders=0;
};
const double snap=1.2,join=2.2,thin=2.6;
void addTo(vector<Line>& lines,double pos,double a,double b){
    if(b-a<1.5)return;
    for(auto& l:lines)if(abs(l.pos-pos)<=snap){l.segs.push_back({a,b});return;}
    lines.push_back({pos,{{a,b}}});
}
void normalise(vector<Line>& lines){
    for(auto& l:lines){
        sort(l.segs.begin(),l.segs.end(),[](const Seg& x,const Seg& y){return x.a<y.a;});
        vector<Seg> out;
        for(auto s:l.segs){
            if(!out.empty()&&s.a<=out.back().b+join)out.back().b=max(out.back().b,s.b);else out.push_back(s);
        }
        l.segs=out;
    }
    sort(lines.begin(),lines.end(),[](const Line& x,const Line& y){return x.pos<y.pos;});
}
bool connected(const Line& l,double a,double b){
    for(auto& s:l.segs)if(s.a<=a+1.8&&s.b>=b-1.8)return true;
    return false;
}
bool touches(const Line& l,double v){for(auto& s:l.segs)if(v>=s.a-1.8&&v<=s.b+1.8)return true;return false;}
Result build(const Page& p){
    Result R;
    for(auto& e:p.lines){
        if(abs(e.y-e.Y)<.7&&abs(e.x-e.X)>=2){addTo(R.H,(e.y+e.Y)/2,min(e.x,e.X),max(e.x,e.X));R.strokes++;}
        else if(abs(e.x-e.X)<.7&&abs(e.y-e.Y)>=2){addTo(R.V,(e.x+e.X)/2,min(e.y,e.Y),max(e.y,e.Y));R.strokes++;}
    }
    for(auto& b:p.colors){
        double w=b.r-b.l,h=b.t-b.b;
        if(h<=thin&&w>=3){addTo(R.H,b.y(),b.l,b.r);R.thinFills++;}
        else if(w<=thin&&h>=3){addTo(R.V,b.x(),b.b,b.t);R.thinFills++;}
    }
    for(auto& b:p.boxes){
        if(b.r-b.l<4||b.t-b.b<4)continue;
        addTo(R.H,b.b,b.l,b.r);addTo(R.H,b.t,b.l,b.r);addTo(R.V,b.l,b.b,b.t);addTo(R.V,b.r,b.b,b.t);R.borders++;
    }
    normalise(R.H);normalise(R.V);
    if(R.H.size()>400||R.V.size()>400)return R;
    // nodes: where a vertical line meets a horizontal one
    int nh=int(R.H.size()),nv=int(R.V.size());
    vector<vector<char>> node(size_t(nh),vector<char>(size_t(nv),0));
    for(int i=0;i<nh;i++)for(int j=0;j<nv;j++)
        node[size_t(i)][size_t(j)]=touches(R.H[size_t(i)],R.V[size_t(j)].pos)&&touches(R.V[size_t(j)],R.H[size_t(i)].pos);
    // H sorted ascending by y; the "top" edge of a cell is the larger y
    long budget=6000000;
    for(int top=nh-1;top>=0;top--){
        for(int left=0;left<nv;left++){
            if(!node[size_t(top)][size_t(left)])continue;
            bool found=false;
            for(int right=left+1;right<nv&&!found;right++){
                if(!node[size_t(top)][size_t(right)])continue;
                if(!connected(R.H[size_t(top)],R.V[size_t(left)].pos,R.V[size_t(right)].pos))break;
                for(int bottom=top-1;bottom>=0;bottom--){
                    if(--budget<0)return R;
                    if(!connected(R.V[size_t(left)],R.H[size_t(bottom)].pos,R.H[size_t(top)].pos))break;
                    if(!node[size_t(bottom)][size_t(left)])continue;
                    if(!node[size_t(bottom)][size_t(right)])continue;
                    if(!connected(R.V[size_t(right)],R.H[size_t(bottom)].pos,R.H[size_t(top)].pos))continue;
                    if(!connected(R.H[size_t(bottom)],R.V[size_t(left)].pos,R.V[size_t(right)].pos))continue;
                    Cell c;c.r={R.V[size_t(left)].pos,R.H[size_t(bottom)].pos,R.V[size_t(right)].pos,R.H[size_t(top)].pos};
                    if(c.r.r-c.r.l>=3&&c.r.t-c.r.b>=3){R.cells.push_back(c);found=true;}
                    break;
                }
            }
        }
    }
    // connected regions: cells sharing an edge belong to one table
    int n=int(R.cells.size());vector<int> dsuLink(static_cast<size_t>(n),0);iota(dsuLink.begin(),dsuLink.end(),0);
    function<int(int)> dsuRoot=[&](int x){return dsuLink[size_t(x)]==x?x:dsuLink[size_t(x)]=dsuRoot(dsuLink[size_t(x)]);};
    for(int i=0;i<n;i++)for(int j=i+1;j<n;j++){
        auto& a=R.cells[size_t(i)].r;auto& b=R.cells[size_t(j)].r;
        double ox=min(a.r,b.r)-max(a.l,b.l),oy=min(a.t,b.t)-max(a.b,b.b);
        bool side=(abs(a.r-b.l)<=1.8||abs(b.r-a.l)<=1.8)&&oy>2,stack=(abs(a.t-b.b)<=1.8||abs(b.t-a.b)<=1.8)&&ox>2;
        if(side||stack)dsuLink[size_t(dsuRoot(i))]=dsuRoot(j);
    }
    map<int,int> ids;
    for(int i=0;i<n;i++){
        int root=dsuRoot(i);
        if(!ids.count(root)){ids[root]=int(R.tables.size());R.tables.push_back({});}
        auto& t=R.tables[size_t(ids[root])];R.cells[size_t(i)].table=ids[root];t.cells.push_back(i);
    }
    for(auto& t:R.tables){
        t.r={1e9,1e9,-1e9,-1e9};
        auto cluster=[](vector<double> v){
            sort(v.begin(),v.end());vector<double> out;
            for(double x:v)if(out.empty()||x-out.back()>snap*1.5)out.push_back(x);return out;
        };
        vector<double> xs,ys;
        for(int i:t.cells){
            auto& c=R.cells[size_t(i)];
            t.r.l=min(t.r.l,c.r.l);t.r.b=min(t.r.b,c.r.b);t.r.r=max(t.r.r,c.r.r);t.r.t=max(t.r.t,c.r.t);
            xs.push_back(c.r.l);xs.push_back(c.r.r);ys.push_back(c.r.b);ys.push_back(c.r.t);
        }
        t.xs=cluster(xs);t.ys=cluster(ys);reverse(t.ys.begin(),t.ys.end());// row 0 is the top
        t.rows=int(t.ys.size())-1;t.cols=int(t.xs.size())-1;
        auto idx=[&](const vector<double>& v,double x){
            int best=0;double d=1e9;for(size_t k=0;k<v.size();k++)if(abs(v[k]-x)<d){d=abs(v[k]-x);best=int(k);}return best;
        };
        for(int i:t.cells){
            auto& c=R.cells[size_t(i)];
            c.c0=idx(t.xs,c.r.l);c.c1=idx(t.xs,c.r.r)-1;c.r0=idx(t.ys,c.r.t);c.r1=idx(t.ys,c.r.b)-1;
            if(c.c1<c.c0)c.c1=c.c0;if(c.r1<c.r0)c.r1=c.r0;
        }
    }
    // text per cell: a run belongs to the cell that holds its centre
    for(size_t k=0;k<p.runs.size();k++){
        auto& run=p.runs[k];double cx=run.rect.x(),cy=run.rect.y();
        int best=-1;double area=1e18;
        for(int i=0;i<n;i++){
            auto& c=R.cells[size_t(i)];
            if(c.r.has(cx,cy)){double a=(c.r.r-c.r.l)*(c.r.t-c.r.b);if(a<area){area=a;best=i;}}
        }
        if(best>=0){R.cells[size_t(best)].runs.push_back(int(k));R.cells[size_t(best)].empty=false;}
    }
    for(auto& c:R.cells){
        sort(c.runs.begin(),c.runs.end(),[&](int a,int b){
            auto& x=p.runs[size_t(a)];auto& y=p.runs[size_t(b)];
            if(abs(x.rect.y()-y.rect.y())>3)return x.rect.y()>y.rect.y();return x.rect.l<y.rect.l;});
        for(int k:c.runs)c.text+=p.runs[size_t(k)].text;
    }
    return R;
}
}

#pragma once
// Simtronix preview API. The constructor takes GPIO numbers in the module's
// displayed signal order. Call begin() in setup after the worker is ready.
class SimPort {
  int pins[16], count, handle=-1;
public:
  template<class... Pins> SimPort(Pins... p):pins{int(p)...},count(sizeof...(p)) {}
  bool begin(){
    sense(20,0,0);
    for(int i=0;i<count;i++)sense(21,pins[i],0);
    handle=int(sense(22,0,0));
    return handle>=0;
  }
  double read(int channel=0){return sense(23,handle,channel);}
  bool send(byte b){return sense(24,handle,b)==1;}
  bool put(int index,char c){return sense(25,handle,double(index)*256+byte(c))==1;}
  bool pixel(int index,unsigned int rgb){return sense(26,handle,double(index)*16777216+(rgb&0xffffff))==1;}
  bool fill(unsigned int rgb){return sense(27,handle,rgb&0xffffff)==1;}
};

#pragma once
#include <Arduino.h>
// The bridge keeps a bounded transaction buffer in the simulation worker.
class TwoWire {
  int address = -1;
public:
  bool begin(int sda=SDA,int scl=SCL){sense(10,sda,scl);return true;}
  void setClock(unsigned long){}
  void beginTransmission(int a){address=a;sense(11,a,0);}
  int write(int b){return sense(12,address,b);}
  int write(const uint8_t *p,int n){int i=0;while(i<n&&write(p[i]))i++;return i;}
  int endTransmission(bool stop=true){return sense(13,address,stop);}
  int requestFrom(int a,int count,bool stop=true){return sense(14,a,count);}
  int available(){return sense(15,0,0);}
  int read(){return sense(16,0,0);}
};
TwoWire Wire;

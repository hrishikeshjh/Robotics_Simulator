#pragma once
#include <Arduino.h>
// The bridge keeps a bounded transaction buffer in the simulation worker.
class TwoWire {
  int address = -1;
public:
  bool begin(int sda=SDA,int scl=SCL){sense(10,sda,scl);return true;}
  void setClock(unsigned long hz){sense(18,0,hz);}
  void beginTransmission(int a){address=a;sense(11,a,0);}
  int write(int b){return sense(12,address,b);}
  int write(const uint8_t *p,int n){int i=0;while(i<n&&write(p[i]))i++;return i;}
  int endTransmission(bool stop=true){int status=sense(13,address,stop);wait_us(sense(17,0,0));return status;}
  int requestFrom(int a,int count,bool stop=true){int n=sense(14,a,count);wait_us(sense(17,0,0));return n;}
  int available(){return sense(15,0,0);}
  int read(){return sense(16,0,0);}
};
TwoWire Wire;

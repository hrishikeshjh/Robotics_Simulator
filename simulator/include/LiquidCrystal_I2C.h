#pragma once
#include <Wire.h>
class LiquidCrystal_I2C {
  int address;
  void send(int b,bool data=false){
    Wire.beginTransmission(address);
    for(int shift=4;shift>=0;shift-=4){
      int v=(((b>>shift)&15)<<4)|8|data;
      Wire.write(v|4); Wire.write(v);
    }
    Wire.endTransmission();
  }
public:
  LiquidCrystal_I2C(int addr,int columns,int rows):address(addr){}
  void init(){Wire.begin();clear();}
  void begin(){init();}
  void backlight(){}
  void clear(){send(1);}
  void home(){send(2);}
  void setCursor(int col,int row){send(128+col+(row?64:0));}
  void write(uint8_t b){send(b,true);}
  void print(const char *s){while(*s)write(*s++);}
  void print(char c){write(c);}
  void print(int n){
    unsigned int v=n;
    if(n<0){write('-');v=0-v;}
    char a[10];int i=0;
    do{a[i++]='0'+v%10;v/=10;}while(v);
    while(i)write(a[--i]);
  }
};

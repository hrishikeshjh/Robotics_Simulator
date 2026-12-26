#pragma once
class Servo {
  int pin=-1,angle=90;
public:
  int attach(int p,int min=544,int max=2400){pin=p;return 1;}
  void write(int v){angle=constrain(v,0,180);drive(3,pin,angle);}
  void writeMicroseconds(int us){write(map(us,500,2500,0,180));}
  int read(){return angle;}
  void detach(){pin=-1;}
};

#pragma once
class Servo {
  int pin=-1, angle=90, minimum=544, maximum=2400;
  void pulse(int us) {
    if (pin < 0) return;
    drive(3,pin,angle);
    drive(5,pin,us);
  }
public:
  int attach(int p,int min=544,int max=2400){
    if (min<1 || max<=min || max>=20000) return 0;
    if (pin>=0 && pin!=p) detach();
    pin=p; minimum=min; maximum=max;
    writeMicroseconds(1500);
    return 1;
  }
  void write(int v){
    angle=constrain(v,0,180);
    pulse(map(angle,0,180,minimum,maximum));
  }
  void writeMicroseconds(int us){
    us=constrain(us,minimum,maximum);
    angle=map(us,minimum,maximum,0,180);
    pulse(us);
  }
  int read(){return angle;}
  void detach(){if(pin>=0) pinMode(pin,INPUT);pin=-1;}
};

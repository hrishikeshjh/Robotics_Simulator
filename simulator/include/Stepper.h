#pragma once
class Stepper{
  int pin,steps,rpm=15;
public:
  Stepper(int n,int p,int b,int c,int d):pin(p),steps(n){}
  void setSpeed(long v){rpm=v;}
  void step(int n){if(rpm<=0||steps<=0)return;for(int i=0;i<__builtin_abs(n);++i){drive(4,pin,(n<0?-360.:360.)/steps);wait_us(60000000./(steps*rpm));}}
};

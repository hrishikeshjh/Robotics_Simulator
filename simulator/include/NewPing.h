#pragma once
class NewPing{
  int trig,echo,limit;
public:
  NewPing(int t,int e,int maxDist=400):trig(t),echo(e),limit(maxDist){}
  unsigned int ping(){digitalWrite(trig,HIGH);delayMicroseconds(10);digitalWrite(trig,LOW);return pulseIn(echo,HIGH,limit*59);}
  unsigned int ping_cm(){return (ping()+29)/58;}
};

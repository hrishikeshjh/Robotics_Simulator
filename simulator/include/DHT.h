#pragma once
constexpr int DHT11=11,DHT22=22;
class DHT{
  int pin,type;
public:
  DHT(int p,int t):pin(p),type(t){}
  void begin(){}
  float readHumidity(){return sense(5,pin,type);}
  float readTemperature(bool fahrenheit=false){float t=sense(4,pin,type);return fahrenheit?t*1.8+32:t;}
};

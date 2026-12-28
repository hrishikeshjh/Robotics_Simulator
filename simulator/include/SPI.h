#pragma once
#include <Arduino.h>
constexpr int MSBFIRST=1, LSBFIRST=0, SPI_MODE0=0;
#ifdef ESP32
constexpr int SCK=18,MOSI=23,MISO=19,SS=5;
#else
constexpr int SCK=13,MOSI=11,MISO=12,SS=10;
#endif
struct SPISettings {
  double half;
  int order;
  SPISettings(unsigned long hz=1000000,int bitOrder=MSBFIRST,int mode=SPI_MODE0):half(500000.0/(hz?hz:1)),order(bitOrder){}
};
class SPIClass {
  SPISettings settings;
public:
  void begin(){
    pinMode(SCK,OUTPUT);pinMode(MOSI,OUTPUT);pinMode(MISO,INPUT);
    digitalWrite(SCK,LOW);
  }
  void beginTransaction(SPISettings config){settings=config;}
  void endTransaction(){}
  uint8_t transfer(uint8_t value){
    uint8_t in=0;
    for(int i=0;i<8;i++){
      int bit=settings.order==MSBFIRST?7-i:i;
      digitalWrite(MOSI,(value>>bit)&1);
      wait_us(settings.half);
      digitalWrite(SCK,HIGH);
      in|=digitalRead(MISO)<<bit;
      wait_us(settings.half);
      digitalWrite(SCK,LOW);
    }
    return in;
  }
};
SPIClass SPI;

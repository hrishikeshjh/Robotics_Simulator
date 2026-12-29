#pragma once
// The simulator imports only the operations implemented in the browser worker.
using byte=unsigned char;
using uint8_t=unsigned char;
using uint16_t=unsigned short;
using uint32_t=unsigned int;
using boolean=bool;
constexpr int HIGH=1,LOW=0,INPUT=1,OUTPUT=2,INPUT_PULLUP=3;
#if defined(MEGA)
constexpr int A0=54,A1=55,A2=56,A3=57,A4=58,A5=59,A6=60,A7=61,A8=62,A9=63,A10=64,A11=65,A12=66,A13=67,A14=68,A15=69,SDA=20,SCL=21,LED_BUILTIN=13;
#elif defined(PICO)
constexpr int A0=26,A1=27,A2=28,SDA=4,SCL=5;
#elif defined(NODEMCU)
constexpr int A0=17,D0=16,D1=5,D2=4,D3=0,D4=2,D5=14,D6=12,D7=13,D8=15,SDA=4,SCL=5,LED_BUILTIN=2;
#elif defined(ESP32S3)
constexpr int A0=1,A1=2,A2=3,A3=4,A4=5;
#elif defined(ESP32C3) || defined(ESP32C6)
constexpr int A0=0,A1=1,A2=2,A3=3,A4=4;
#elif defined(DEVKIT)
constexpr int A0=32,A1=33,A2=34,A3=35,A4=36,A5=39,SDA=21,SCL=22;
#elif defined(ESP32)
constexpr int A0=36,A3=39,A4=32,A5=33,A6=34,A7=35,SDA=21,SCL=22;
#else
#ifdef NANO
constexpr int A6=20,A7=21;
#endif
constexpr int A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,SDA=18,SCL=19,LED_BUILTIN=13;
#endif
#define F(x) x
#define NAN __builtin_nanf("")
#define isnan(x) __builtin_isnan(x)
extern "C" {
void wait_us(double us);
double clock_us();
double sense(int kind,int pin,double arg);
void drive(int kind,int pin,double val);
void message(const char*);
void number(double value,int digits);
}
inline unsigned long millis(){return clock_us()/1000;}
inline unsigned long micros(){return clock_us();}
inline void delay(unsigned long ms){ wait_us(ms*1000.0); }
inline void delayMicroseconds(unsigned int us){ wait_us(us); }
inline void pinMode(int pin,int mode){drive(0,pin,mode);}
inline void digitalWrite(int pin,int v){drive(1,pin,v?1:0);}
inline void analogWrite(int pin,int v){drive(2,pin,v);}
inline int analogRead(int pin){return sense(1,pin,0);}
inline int digitalRead(int pin){return sense(2,pin,0);}
inline unsigned long pulseIn(int pin,int state,unsigned long timeout=1000000){
  auto t=sense(3,pin,state);if(!t||t>timeout){wait_us(timeout);return 0;}
  wait_us(t);return t;
}
inline long map(long v,long a,long b,long c,long d){return (v-a)*(d-c)/(b-a)+c;}
template<typename T> T constrain(T v,T a,T b){return v<a?a:v>b?b:v;}
struct Port{
  void begin(int){}
  int available(){return sense(8,0,0);}
  int read(){return sense(9,0,0);}
  void print(const char* s){message(s);}
  void print(char c){char a[2]={c,0};message(a);}
  void print(double v,int n=2){number(v,n);}
  void print(float v,int n=2){number(v,n);}
  template<typename T> void print(T v){number(v,0);}
  template<typename... A> void println(A... args){if constexpr(sizeof...(args)>0) print(args...);message("\n");}
};
Port Serial;
extern "C" void sim_break(int line);
#define simBreak() sim_break(__LINE__)

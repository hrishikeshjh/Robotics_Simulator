// Blink
// Turn the LED on for one second,
// then off for one second.

const int ledPin = A2;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  Serial.println("LED on");
  delay(1000);

  digitalWrite(ledPin, LOW);
  Serial.println("LED off");
  delay(1000);
}

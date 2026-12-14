/* 2.0: the home-screen calculator's engine gives the same answers as the app's calculator (js/06-calculator.js). */
import com.notesino.app.CalcEngine;
public class CalcEngineTest {
  static int fails = 0;
  static void ok(String e, String want) { String got; try { got = CalcEngine.format(CalcEngine.evaluate(e), false); } catch (CalcEngine.CalcError x) { got = "ERR:" + x.code; } if (!got.equals(want)) { fails++; System.out.println("FAIL " + e + " → " + got + " (want " + want + ")"); } }
  public static void main(String[] a) {
    String[][] t = {
      {"1+2","3"},{"0.1+0.2","0.3"},{"7*6","42"},{"7×6","42"},{"10/4","2.5"},{"1/3","0.333333333333"},{"2/3","0.666666666667"},
      {"200+10%","220"},{"200-10%","180"},{"50%","0.5"},{"10%*200","20"},{"2(3+4)","14"},{"2(3+4","14"},{"(1+2)(3+4)","21"},
      {"-5+2","-3"},{"--5","5"},{"3-−2","5"},{"1.5*4","6"},{"12345678901234","12345678901234"},{"9007199254740993","9.00719925474e15"},
      {"1/0","ERR:div0"},{"5/(2-2)","ERR:div0"},{"1.2.3","ERR:syntax"},{"(","ERR:syntax"},{")1(","ERR:syntax"},{"","ERR:empty"},{"2*","ERR:syntax"},
      {"0.1*3","0.3"},{"1e","ERR:syntax"},{"100000*100000*100000","1e15"},{"1/1000000000","1e-9"},{"99999999*99999999*999","9.9899998002e18"},{"123456789012345","123456789012345"},
      {"3,5+1","4.5"},{".5+.5","1"},{"10-2-3","5"},{"2*3+4*5","26"},{"(2+3)*4","20"},{"100/3*3","100"},{"7%","0.07"},{"1-1","0"}
    };
    for (String[] x : t) ok(x[0], x[1]);
    if (!CalcEngine.format(new java.math.BigDecimal("2.5"), true).equals("2,5")) { fails++; System.out.println("FAIL decimal comma"); }
    System.out.println(fails == 0 ? "java calc engine ok (" + t.length + " cases)" : fails + " failed");
    System.exit(fails == 0 ? 0 : 1);
  }
}

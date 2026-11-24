package web

import (
	"fmt"
	"log"

	"github.com/labstack/echo/v4"
)

type ClientError struct {
	Status int            `json:"status"`
	Error  error          `json:"error"`
	Data   map[string]any // 응답에 같이 실을 값(없으면 nil) — ErrData
}

func Err(status int, err string, opt ...any) ClientError {
	return ClientError{
		Status: status,
		Error:  fmt.Errorf(err, opt...),
	}
}

// ErrData: 응답 JSON에 message·type 말고 값을 더 싣는 에러
func ErrData(status int, data map[string]any, err string, opt ...any) ClientError {
	e := Err(status, err, opt...)
	e.Data = data
	return e
}

// PanicMiddleware는 핸들러 내 panic을 recover하고 OnPanic을 호출함
func PanicMiddleware(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c echo.Context) (err error) {
		defer func() {
			if rec := recover(); rec != nil {
				// 필요하면 여기서 응답을 작성
				if !c.Response().Committed {
					if clientErr, ok := rec.(ClientError); ok {
						var typ string
						if clientErr.Status >= 500 {
							typ = "SERVER"
						} else {
							typ = "CLIENT"
						}
						body := map[string]any{}
						for k, v := range clientErr.Data {
							body[k] = v
						}
						body["message"], body["type"] = clientErr.Error.Error(), typ
						_ = c.JSON(clientErr.Status, body)
					} else {
						_ = c.JSON(500, map[string]string{
							"message": fmt.Sprintf("%v", rec),
							"type":    "SERVER",
						})
					}
				}
			}
		}()
		return next(c)
	}
}

func LogMiddelware(next echo.HandlerFunc) echo.HandlerFunc {

	return func(c echo.Context) error {
		req := c.Request()
		loc := fmt.Sprintf("%s:%s", req.Method, req.URL.Path)
		// now := time.Now().Unix()
		remote := req.RemoteAddr
		log.Printf("[%s] (%s) START\n", loc, remote)
		defer func() {
			if r := recover(); r != nil {
				log.Printf("[%s] (%s) E N D - FAIL\n", loc, remote)
				panic(r)
			} else {
				log.Printf("[%s] (%s) E N D - SUCCESS\n", loc, remote)
			}
		}()
		return next(c)
	}
}
